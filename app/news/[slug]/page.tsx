// ============================================================
// /news/[slug] — 정책 뉴스 상세 페이지
// ============================================================
// 본문 표시 + 공공누리 출처 표기 + 원문 링크 CTA + 공유 버튼 + 조회수 증가.
// 이미지 재호스팅 금지 (공공누리 제1유형) — 썸네일은 korea.kr 절대경로 그대로.
// Phase 2-B 에서 관련 공고 매칭 · JSON-LD · AdSense 추가 예정.
// ============================================================

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminUser } from "@/lib/admin-auth";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ShareButton } from "@/components/share-button";
import { RelatedPrograms } from "@/components/related-programs";
import { NewsCommentaryBox } from "@/components/news/NewsCommentaryBox";
import { AdSlot } from "@/components/ad-slot";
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
import { ADSENSE_REVIEW_MODE } from "@/lib/adsense-review-mode";
import { SEARCH_REVIEW_MODE } from "@/lib/search-review-mode";
import { safeNewsThumbnailUrl } from "@/lib/news-thumbnail";
import { loadPublishedNewsBySlug } from "@/lib/news-publication/feed";
import { getPublishedNewsReview } from "@/lib/editorial-news";
import { EDITORIAL_NEWS } from "@/lib/editorial-news-data";
import { EditorialNewsDetail, UnreviewedNewsNotice } from "@/components/news/editorial-news-pages";

export const revalidate = 3600; // 상세는 갱신 적어 1시간 ISR

type Props = {
  params: Promise<{ slug: string }>;
};

// 한글 slug 처리: Next.js 16 의 params.slug 가 percent-encoded 형태로 들어오면
// DB 의 raw 한글 slug 와 매칭 실패 → 404. 반드시 decode 한 번 거쳐야 함.
// CP949 등 비정상 인코딩(오래된 봇) 은 throw → null → notFound (500 대신 404).
// blog/[slug]/page.tsx 와 동일 패턴. 2026-04-24 404 버그 수정으로 추가됨.
function safeDecodeSlug(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const slug = safeDecodeSlug(rawSlug);
  const editorial = slug ? await loadPublishedNewsBySlug(slug) : undefined;
  if (editorial) {
    // 자동 발행 글은 사람 검수 기록 없이 색인하지 않습니다.
    const humanReviewed = !editorial.automaticPublication && !!getPublishedNewsReview(editorial);
    return {
      title: `${editorial.title} | 키피오`, description: editorial.answer,
      alternates: { canonical: `/news/${editorial.slug}` },
      robots: { index: humanReviewed, follow: true },
      openGraph: { title: editorial.title, description: editorial.answer, type: "article" },
    };
  }
  if (SEARCH_REVIEW_MODE) return {
    title: "정책뉴스 검수 중 | 키피오", robots: { index: false, follow: true },
  };
  if (!slug) {
    return {
      title: "정책 소식 — 정책알리미",
      robots: SEARCH_REVIEW_MODE ? { index: false, follow: true } : undefined,
    };
  }

  // hidden 포함 모든 row 를 조회해야 metadata 단계에서도 노출 정책을 정확히 판단
  // (anon RLS 로 createClient 를 쓰면 hidden 은 NULL 로 떨어져 404 와 구별 불가).
  const admin = createAdminClient();
  const { data } = await admin
    .from("news_posts")
    .select("title, summary, thumbnail_url, source_outlet, category, is_hidden, classified_at, ai_commentary, body")
    .eq("slug", slug)
    .maybeSingle();

  // 2026-04-24 보도자료(press) 는 비노출 정책 — 404 와 동일 취급
  if (!data || data.category === "press") {
    return {
      title: "정책 소식 — 정책알리미",
      robots: SEARCH_REVIEW_MODE ? { index: false, follow: true } : undefined,
    };
  }

  // 2026-05-30 selective noindex — AdSense review mode off 시점에 "갑작스러운 대량
  // thin page" 위험 차단. summary + classified_at + ai_commentary(P2) 셋 다 채워진
  // row 만 index. ai_commentary NULL = "외부 보도자료 단순 복제" 평가 표면 → noindex 유지.
  // 2026-06-02 — 본문 250자 미만(카드뉴스·짧은 공지)도 thin 으로 noindex. korea.kr 등
  // RSS 요약·전문부재 글이 분류만 완료돼 색인되던 것 차단 (body 보강 불가한 카드 포함).
  // body 길이는 화면 렌더(cleanDescription = HTML 태그·entity 제거)와 동일 기준으로 측정 —
  // 원본 body 에 태그가 섞여 길어도 실제 본문이 250 미만이면 thin 으로 판정(리뷰 P1).
  const isThin =
    !data.summary ||
    !data.classified_at ||
    !data.ai_commentary ||
    cleanDescription(data.body ?? "").length < 250;

  // 모더레이션으로 비공개된 뉴스: 검색엔진 인덱스 제거 신호 noindex,nofollow
  // + canonical 제거. status 는 200 이지만 robots 가 검색 결과에서 빼도록 함.
  if (data.is_hidden) {
    return {
      title: "비공개 뉴스 — 정책알리미",
      robots: { index: false, follow: false },
    };
  }

  // 썸네일 없는 뉴스는 사이트 기본 OG 이미지로 fallback — 카카오톡·페이스북 공유
  // 미리보기가 빈 회색 박스 안 나오게. 기본 OG 는 /opengraph-image (Next.js 자동).
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.keepioo.com";
  const safeThumbnail = safeNewsThumbnailUrl(data.thumbnail_url, data.source_outlet);
  const ogImage = safeThumbnail || `${siteUrl}/opengraph-image`;
  // summary 는 collector 가 raw body 앞부분을 잘라 저장 → &middot;/&hellip; 등 엔티티가
  // 남을 수 있음(특히 helper 비사용 collector). SEO/OG description 은 화면 cleanDescription
  // 을 안 거치므로 여기서 stripHtmlTags 로 엔티티 디코드 + 한 줄 정리(2026-06-03).
  const metaDesc = data.summary ? stripHtmlTags(data.summary) : undefined;
  // 제목도 일부 collector 가 &quot;/&#039;/&nbsp; 엔티티를 raw 로 남김 → 검색결과·OG·
  // twitter 카드에 그대로 노출. title 은 표시 정제 경로가 없어 여기서 stripHtmlTags 적용.
  const metaTitle = stripHtmlTags(data.title);
  return {
    title: `${metaTitle} | 정책알리미`,
    description: metaDesc,
    alternates: { canonical: `/news/${slug}` },
    // SEARCH_REVIEW_MODE 또는 isThin(분류·summary 미완) 시 noindex follow.
    robots: SEARCH_REVIEW_MODE || isThin
      ? {
          index: false,
          follow: true,
        }
      : undefined,
    openGraph: {
      title: metaTitle,
      description: metaDesc,
      images: [{ url: ogImage }],
      type: "article",
    },
    twitter: {
      card: "summary_large_image",
      title: metaTitle,
      description: metaDesc,
      images: [ogImage],
    },
  };
}

export default async function NewsDetailPage({ params }: Props) {
  const { slug: rawSlug } = await params;
  const slug = safeDecodeSlug(rawSlug);
  if (!slug) notFound();
  const editorial = await loadPublishedNewsBySlug(slug);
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

      {/* Breadcrumb */}
      <nav className="text-sm text-grey-700 mb-6">
        <Link
          href="/news"
          className="font-medium no-underline hover:text-blue-500 transition-colors"
        >
          정책 소식
        </Link>
        <span className="mx-2 text-grey-600">&gt;</span>
        <span className="text-grey-900 font-medium">
          {cleanTitle.length > 30
            ? cleanTitle.substring(0, 30) + "..."
            : cleanTitle}
        </span>
      </nav>

      {/* 배지: 카테고리 + 부처 + 원 언론사(네이버 검색 수집분).
          저작권법 제37조(출처 명시) — 원 언론사 도메인을 시각적으로 노출. */}
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <span
          className={`text-[13px] font-semibold px-2.5 py-1 rounded-md ${categoryColor}`}
        >
          {categoryLabel}
        </span>
        {post.ministry && (
          <span className="text-[13px] font-semibold px-2.5 py-1 rounded-md bg-grey-100 text-grey-700">
            {post.ministry}
          </span>
        )}
        {post.source_outlet && (
          <span className="text-[13px] font-semibold px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-100">
            출처: {post.source_outlet}
          </span>
        )}
      </div>

      {/* 제목 */}
      <h1 className="text-[32px] font-bold tracking-[-1.2px] text-grey-900 mb-3 max-md:text-[24px]">
        {cleanTitle}
      </h1>

      {/* 메타: 발행일 + 조회수 */}
      <div className="flex items-center gap-3 mb-8 flex-wrap text-[13px] text-grey-600">
        <span>{dateLabel}</span>
        {post.view_count > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>조회 {post.view_count.toLocaleString()}회</span>
          </>
        )}
      </div>

      {/* 썸네일 — 안전한 first-party HTTPS 이미지만 렌더. 외부 언론사 이미지는 인증서/핫링크 실패 방지를 위해 생략 */}
      {safeThumbnail && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeThumbnail}
          alt={`${cleanTitle} 관련 이미지`}
          className="w-full aspect-[16/9] object-cover rounded-2xl mb-8 bg-grey-100"
        />
      )}

      {/* 2026-05-30 P2 — keepioo 자체 해설 박스 (ai_commentary 채워진 row 만 렌더). */}
      <NewsCommentaryBox commentary={post.ai_commentary ?? null} />

      {/* 본문 — cleanDescription + paragraphizeNewsBody 로 자동 단락 분할 후
          단락별 <p> 렌더. RSS body 가 한 덩어리 평문이라 글자 벽 가독성 이슈 해소.
          폰트는 본문 표준 17px / 모바일 16px, 줄간 1.85 (한국어 본문 권장치). */}
      {bodyParagraphs.length > 0 && (
        <div className="text-[17px] text-grey-900 leading-[1.85] tracking-[-0.1px] mb-10 max-md:text-[16px] max-md:leading-[1.8]">
          {bodyParagraphs.map((para, idx) => (
            <p
              key={idx}
              className="mb-5 last:mb-0 whitespace-pre-wrap break-keep"
            >
              {para}
            </p>
          ))}
        </div>
      )}

      {/* 원문 CTA — license 별 분기.
          - 공공누리(KOGL-Type1): 정책브리핑 안내 + "korea.kr 에서 보기"
          - 네이버 검색(naver-news-api): 원 언론사 안내 + 도메인 노출
          저작권법 제37조(출처 명시) + 네이버 OpenAPI 약관 준수. */}
      <div className="bg-blue-50 border border-blue-100 rounded-2xl px-6 py-6 mb-8">
        <div className="text-[15px] font-bold text-grey-900 mb-2">
          원문 보기 · 자세한 정보
        </div>
        {post.license === "naver-news-api" ? (
          <p className="text-[13px] text-grey-700 leading-[1.6] mb-4">
            이 기사는 네이버 뉴스 검색을 통해 수집된{" "}
            <b>{post.source_outlet ?? "원 언론사"}</b> 의 자료입니다. 원문 저작권은
            해당 언론사에 있으며, 본문 일부는 keepioo 가 정책 키워드를 추출하기
            위해 가공·요약했어요. 사진·영상 등 전체 내용은 원문에서 확인하세요.
          </p>
        ) : (
          <p className="text-[13px] text-grey-700 leading-[1.6] mb-4">
            이 뉴스는 공공누리 제1유형으로 개방된 정책브리핑(korea.kr) 자료를
            활용했어요. 사진·영상·첨부파일 등 전체 자료는 원문에서 확인할 수 있어요.
          </p>
        )}
        <a
          href={post.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-5 bg-blue-500 text-white text-[14px] font-semibold rounded-lg no-underline hover:bg-blue-600"
        >
          {post.license === "naver-news-api"
            ? `${post.source_outlet ?? "원문"} 에서 보기`
            : "korea.kr 에서 보기"}
          <span aria-hidden="true">↗</span>
        </a>
      </div>

      {/* 공유 */}
      <div className="mb-8">
        <ShareButton />
      </div>

      {/* AdSense 슬롯 — 원문 CTA·공유 끝, 관련 공고 섹션 바로 위.
          AdSense 정책상 "위치" 가 중요: 본문 전부 읽은 독자에게 자연스럽게 광고 →
          키피오 USP 인 관련 공고 로 이어지는 흐름. 광고가 차단기 역할 안 하게 배치. */}
      {!ADSENSE_REVIEW_MODE && (
        <div className="my-8 -mx-10 max-md:-mx-6">
          <AdSlot placement="detail" />
        </div>
      )}

      {/* 관련 공고 — keepioo 의 진짜 차별점. 뉴스 읽고 바로 신청 가능한 공고로. */}
      <RelatedPrograms
        programs={relatedPrograms}
        title="이 뉴스와 관련된 공고"
        hint="지금 신청 가능한 공고 중 이 뉴스의 키워드와 연결된 것들이에요."
      />

      {/* 라이선스 표기 — license 별 분기.
          - KOGL-Type1: 공공누리 의무 표기 (출처표시·상업이용·변형 허용)
          - naver-news-api: 네이버 약관·저작권법 출처 명시 (원 언론사 + 네이버 검색) */}
      {post.license === "naver-news-api" ? (
        <p className="text-[12px] text-grey-600 leading-[1.6] text-center pt-8 border-t border-grey-100">
          본 기사는 네이버 뉴스 검색 API 를 통해 수집된{" "}
          <a
            href={post.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-grey-700 underline hover:text-grey-900"
          >
            {post.source_outlet ?? "원 언론사"}
          </a>
          의 자료입니다. 원문 저작권은 해당 언론사에 있으며, 인용은 저작권법 제28조
          정당 범위 내에서 출처를 명시하여 이루어집니다.
        </p>
      ) : (
        <p className="text-[12px] text-grey-600 leading-[1.6] text-center pt-8 border-t border-grey-100">
          본 자료는 공공누리 제1유형 (KOGL-Type1) 으로 개방된{" "}
          <a
            href={post.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-grey-700 underline hover:text-grey-900"
          >
            정책브리핑(korea.kr)
          </a>
          의 자료를 활용합니다. 출처표시 · 상업이용·변형 허용.
        </p>
      )}
    </main>
  );
}
