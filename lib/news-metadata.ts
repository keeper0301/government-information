import { createAdminClient } from "@/lib/supabase/admin";
import type { Metadata } from "next";
import { SEARCH_REVIEW_MODE } from "@/lib/search-review-mode";
import { safeNewsThumbnailUrl } from "@/lib/news-thumbnail";
import { loadPublishedNewsBySlug } from "@/lib/news-publication/feed";
import { getPublishedNewsReview } from "@/lib/editorial-news";
import { cleanDescription, stripHtmlTags } from "@/lib/utils";
import { getEditorialNewsPhoto } from "@/lib/editorial-news-images";
type Props = {
  params: Promise<{ slug: string }>;
};

// 한글 slug 처리: Next.js 16 의 params.slug 가 percent-encoded 형태로 들어오면
// DB 의 raw 한글 slug 와 매칭 실패 → 404. 반드시 decode 한 번 거쳐야 함.
// CP949 등 비정상 인코딩(오래된 봇) 은 throw → null → notFound (500 대신 404).
// blog/[slug]/page.tsx 와 동일 패턴. 2026-04-24 404 버그 수정으로 추가됨.
export function safeDecodeSlug(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export async function newsMetadata({ params }: Props): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const slug = safeDecodeSlug(rawSlug);
  const editorial = slug ? await loadPublishedNewsBySlug(slug) : undefined;
  if (editorial) {
    // 자동 발행 글은 사람 검수 기록 없이 색인하지 않습니다.
    const humanReviewed = !editorial.automaticPublication && !!getPublishedNewsReview(editorial);
    const photo = getEditorialNewsPhoto(editorial);
    const site = "https://www.keepioo.com";
    const image = photo && /^\/images\/news\/[a-zA-Z0-9_.-]+$/.test(photo.url)
      ? { url: site + photo.url, alt: photo.alt, width: photo.width, height: photo.height }
      : { url: site + "/opengraph-image", alt: "키피오 정책뉴스" };
    return {
      title: `${editorial.title} | 키피오`, description: editorial.answer,
      alternates: { canonical: `/news/${editorial.slug}` },
      robots: { index: humanReviewed, follow: true },
      openGraph: { title: editorial.title, description: editorial.answer, type: "article",
        url: site + "/news/" + editorial.slug, images: [image] },
      twitter: { card: "summary_large_image", title: editorial.title, description: editorial.answer, images: [image.url] },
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
