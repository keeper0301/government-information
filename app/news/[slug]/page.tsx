import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminUser } from "@/lib/admin-auth";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BreadcrumbSchema } from "@/components/json-ld";
import {
  NEWS_CATEGORY_LABEL,
  NEWS_CATEGORY_COLOR,
  type NewsCategory,
} from "@/components/news-card";
import { cleanDescription, formatKoreanDate, paragraphizeNewsBody, stripHtmlTags } from "@/lib/utils";
import { findRelatedPrograms } from "@/lib/news-matching";
import { safeJsonLd } from "@/lib/json-ld-safe";
import { HideNewsButton } from "./HideNewsButton";
import { HiddenNewsNotice } from "./HiddenNewsNotice";
import { AdminRestoreBanner } from "./AdminRestoreBanner";
import { SEARCH_REVIEW_MODE } from "@/lib/search-review-mode";
import { safeNewsThumbnailUrl } from "@/lib/news-thumbnail";
import { matchesApprovedNews } from "@/lib/news-publication/approved-list";
import { loadPublishedNewsBySlug } from "@/lib/news-publication/feed";
import { EDITORIAL_NEWS } from "@/lib/editorial-news-data";
import { EditorialNewsDetail, UnreviewedNewsNotice } from "@/components/news/editorial-news-pages";

import { NewsDetailBody } from "@/components/news/news-detail-body";
import { newsMetadata, safeDecodeSlug } from "@/lib/news-metadata";
export const revalidate = 3600; // 상세는 갱신 적어 1시간 ISR

type Props = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  return newsMetadata(props);
}

export default async function NewsDetailPage({ params }: Props) {
  const { slug: rawSlug } = await params;
  const slug = safeDecodeSlug(rawSlug);
  if (!slug) notFound();
  const editorial = await loadPublishedNewsBySlug(slug);
  // 기존 공유 주소에서도 목록과 같은 원문 검수값을 확인합니다.
  if (editorial?.automaticPublication && SEARCH_REVIEW_MODE && !matchesApprovedNews(editorial, slug))
    return <UnreviewedNewsNotice />;
  if (editorial) return <EditorialNewsDetail article={editorial} />;
  // 초안 본문은 숨기고, 기존 기사는 주소 존재 여부만 확인합니다.
  if (SEARCH_REVIEW_MODE) {
    if (EDITORIAL_NEWS.some(article => article.slug === slug)) return <UnreviewedNewsNotice />;
    const { data: existing } = await createAdminClient().from("news_posts")
      .select("slug,category").eq("slug", slug).maybeSingle();
    if (!existing || existing.category === "press") notFound();
    return <UnreviewedNewsNotice />;
  }

  // 현재 로그인 사용자 (admin 여부 판별용 — hidden 페이지 분기·우상단 숨김 버튼)
  const supabaseAuth = await createClient();
  const {
    data: { user },
  } = await supabaseAuth.auth.getUser();
  const isAdmin = isAdminUser(user?.email);

  // 본문 조회는 service_role 로 — hidden 행도 받아와서 운영 화면용 분기를 일원화.
  // 공개 노출은 아래 분기에서 isAdmin·is_hidden 조합으로 직접 결정.
  const supabase = createAdminClient();
  const { data: post } = await supabase
    .from("news_posts")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  // 2026-04-24 보도자료(press) 는 비노출 정책 — 기존 URL 직접 접근해도 404
  if (!post || post.category === "press") notFound();

  // 모더레이션 비공개 — 일반 사용자에게는 검색 엔진 인덱싱 차단된 안내 페이지.
  // admin 은 그대로 본문을 보고 상단 배너를 통해 복원 가능 (아래 일반 흐름 진행).
  if (post.is_hidden && !isAdmin) {
    return <HiddenNewsNotice />;
  }

  // 제목 엔티티 정제 — H1·JSON-LD headline·breadcrumb 는 raw 노출 경로라 일부
  // collector 의 &quot;/&#039;/&nbsp; 가 그대로 보임. stripHtmlTags 로 통일 (2026-06-03).
  const cleanTitle = stripHtmlTags(post.title);

  // 조회수 증가 (fire-and-forget) — 실패해도 상세 렌더에는 영향 없음
  supabase
    .rpc("increment_view_count", {
      p_table_name: "news_posts",
      p_row_id: post.id,
    })
    .then(({ error }) => {
      if (error) console.error("view count error:", error);
    });

  const categoryLabel =
    NEWS_CATEGORY_LABEL[post.category as NewsCategory] ?? post.category;
  const categoryColor =
    NEWS_CATEGORY_COLOR[post.category as NewsCategory] ??
    "bg-grey-100 text-grey-700";
  const dateLabel = formatKoreanDate(post.published_at);
  const safeThumbnail = safeNewsThumbnailUrl(post.thumbnail_url, post.source_outlet);
  // RSS body 는 평문 한 덩어리로 저장돼 가독성이 매우 떨어짐.
  // paragraphizeNewsBody 로 한국어 종결 어미 기준 자동 단락 분할.
  const cleanedBody = post.body
    ? paragraphizeNewsBody(cleanDescription(post.body))
    : null;
  const bodyParagraphs = cleanedBody
    ? cleanedBody.split("\n\n").filter((p) => p.trim())
    : [];

  // 관련 공고 매칭 — 뉴스 keywords 기반으로 welfare/loan 에서 현재 신청 가능한
  // 공고 최대 4건 추천. keepioo USP: 뉴스 읽고 → 바로 신청 가능한 공고로 연결.
  const relatedPrograms =
    post.keywords && post.keywords.length > 0
      ? await findRelatedPrograms({ keywords: post.keywords, limit: 4 })
      : [];

  // JSON-LD Article schema — Google 뉴스·SEO 풍부한 결과용.
  // publisher 는 keepioo (우리가 큐레이션한 주체), author 는 원문 기관 (ministry 또는 정책브리핑).
  // 원문이 아닌 큐레이션임을 mainEntityOfPage + isBasedOn 으로 명시.
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.keepioo.com";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: cleanTitle,
    description: post.summary ? stripHtmlTags(post.summary) : undefined,
    image: safeThumbnail || undefined,
    datePublished: post.published_at,
    dateModified: post.updated_at || post.published_at,
    author: {
      "@type": "Organization",
      name: post.ministry || "대한민국 정책브리핑",
      url: "https://www.korea.kr",
    },
    publisher: {
      "@type": "Organization",
      name: "keepioo",
      url: baseUrl,
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${baseUrl}/news/${post.slug}`,
    },
    isBasedOn: post.source_url,
    license: "https://www.kogl.or.kr/info/license.do#01-tab",
  };

  return (
    <main className="pt-28 pb-20 max-w-[760px] mx-auto px-6 lg:px-10">
      {/* JSON-LD NewsArticle schema */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <BreadcrumbSchema
        items={[
          { name: "홈", url: baseUrl },
          { name: "정책소식", url: `${baseUrl}/news` },
          { name: cleanTitle, url: `${baseUrl}/news/${post.slug}` },
        ]}
      />

      {/* admin 배너 — hidden 상태에서 admin 본인이 들어왔을 때만 노출.
          일반 사용자에게는 위 분기에서 HiddenNotice 가 대신 그려진다. */}
      {isAdmin && post.is_hidden && (
        <AdminRestoreBanner
          slug={post.slug}
          hiddenAt={post.hidden_at ?? null}
          hiddenReason={post.hidden_reason ?? null}
        />
      )}

      {/* admin 전용 우상단 — 공개 상태 뉴스에 한해 빠른 숨김 버튼 노출 */}
      {isAdmin && !post.is_hidden && (
        <div className="flex justify-end mb-4">
          <HideNewsButton slug={post.slug} />
        </div>
      )}

      <NewsDetailBody {...{ post, cleanTitle, categoryColor, categoryLabel, dateLabel,
        safeThumbnail, bodyParagraphs, relatedPrograms }} />
    </main>
  );
}
