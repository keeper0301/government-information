import Link from "next/link";
import { ShareButton } from "@/components/share-button";
import { RelatedPrograms } from "@/components/related-programs";
import { NewsCommentaryBox } from "@/components/news/NewsCommentaryBox";
import { AdSlot } from "@/components/ad-slot";
import { ADSENSE_REVIEW_MODE } from "@/lib/adsense-review-mode";
import type { findRelatedPrograms } from "@/lib/news-matching";

type Props = {
  post: { ministry: string | null; source_outlet: string | null; view_count: number;
    ai_commentary: string | null; license: string | null; source_url: string };
  cleanTitle: string; categoryColor: string; categoryLabel: string; dateLabel: string;
  safeThumbnail: string | null | undefined; bodyParagraphs: string[];
  relatedPrograms: Awaited<ReturnType<typeof findRelatedPrograms>>;
};

export function NewsDetailBody({ post, cleanTitle, categoryColor, categoryLabel, dateLabel,
  safeThumbnail, bodyParagraphs, relatedPrograms }: Props) {
  return (
    <>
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
    </>
  );
}
