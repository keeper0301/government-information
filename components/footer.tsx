// ============================================================
// Footer — 사이트 공통 하단
// ============================================================
// 구성 (위→아래):
//   1. 마스트헤드 + 주요 링크 (도움말·이용약관·개인정보처리방침·문의)
//   2. 데이터 신선도 (마지막 갱신 시각) — 활성 운영 시그널
//   3. 데이터 출처 안내 (정부 공공데이터)
//   4. 사업자 정보 (전자상거래법 제13조 기본 표시 의무)
//   5. 저작권
// ============================================================

import Link from "next/link";
import { getDataFreshness, formatFreshness } from "@/lib/data-freshness";
import { CATEGORY_HUBS, CATEGORY_SLUGS } from "@/lib/category-hubs";
import { ADSENSE_REVIEW_MODE } from "@/lib/adsense-review-mode";

const footerLinks = ADSENSE_REVIEW_MODE ? [
  { label: "서비스 소개", href: "/about" },
  { label: "정책 가이드", href: "/guides" },
  { label: "편집 정책", href: "/editorial-policy" },
  { label: "출처 정책", href: "/source-policy" },
  { label: "정정 정책", href: "/correction-policy" },
  { label: "도움말", href: "/help" },
  { label: "이용약관", href: "/terms" },
  { label: "개인정보처리방침", href: "/privacy" },
  { label: "문의", href: "/contact" },
] : [
  { label: "1분 진단", href: "/quiz" },
  { label: "서비스 소개", href: "/about" },
  { label: "정책 가이드", href: "/guides" },
  { label: "편집 정책", href: "/editorial-policy" },
  { label: "출처 정책", href: "/source-policy" },
  { label: "정정 정책", href: "/correction-policy" },
  { label: "도움말", href: "/help" },
  { label: "이용약관", href: "/terms" },
  { label: "개인정보처리방침", href: "/privacy" },
  { label: "환불정책", href: "/refund" },
  { label: "문의", href: "/contact" },
];

// 사업자 정보 — 전자상거래 등에서의 소비자보호에 관한 법률 제13조 표시 의무.
// 2026-05-24: 토스페이먼츠 빌링결제 카드사 심사 위해 주소·전화 추가 (사업자등록증 일치).
// 2026-05-26: 자택 = 사업장 — 도로명까지만 표기 (동·호수·단지명 제거).
//   전상법 제13조 의무 충족 (도로명 식별 가능) + 개인 거주지 식별 불가.
//   자영업 통상 패턴이며 토스 빌링 심사 통과 시 사업자등록증 사본은 별도 제출.
// 전화 0507 = 안심번호 (개인 핸드폰 보호).
// host: 전상법 제13조 1항 — 호스팅서비스 제공자 표시 의무.
// dpo: 개인정보보호법 제31조 — 개인정보보호책임자 표시 의무.
const BUSINESS_INFO = {
  name: "키피오",
  ceo: "최관철",
  regNo: "657-24-02265",
  mailOrderNo: "2026-전남순천-7182",
  address: "전라남도 순천시 해룡면 순광로 234-8",
  phone: "0507-1366-9722",
  email: "keeper0301@gmail.com",
  service: "keepioo.com",
  host: "Vercel Inc.",
  dpo: "최관철",
};

export async function Footer() {
  const freshness = ADSENSE_REVIEW_MODE ? null : await getDataFreshness();
  return (
    <footer className="max-w-content mx-auto px-6 lg:px-10 pt-10 lg:pt-12 pb-12 lg:pb-[60px]">
      <div className="flex justify-between items-center mb-5 max-md:flex-col max-md:items-start max-md:gap-4">
        {/* 푸터 마스트헤드 — 헤더와 동일한 토스 풍 단어 강조 (compact) */}
        <div className="flex items-baseline gap-2.5">
          <span className="font-extrabold text-[22px] tracking-[-0.04em] leading-none text-grey-800">
            keepi<span className="text-blue-500">oo</span>
          </span>
          <span className="text-[12px] font-semibold text-grey-500 tracking-[-0.01em]">
            정책알리미
          </span>
        </div>
        <div className="flex gap-5 flex-wrap max-md:gap-x-5 max-md:gap-y-1 max-md:-mx-2">
          {footerLinks.map((link) => {
            // mailto: / tel: / 외부 URL 은 a 태그, 내부 라우팅은 next/link
            const isExternal =
              link.href.startsWith("mailto:") ||
              link.href.startsWith("tel:") ||
              link.href.startsWith("http");
            const className =
              "text-[13px] text-grey-600 no-underline hover:text-grey-700 transition-colors max-md:inline-flex max-md:items-center max-md:min-h-[44px] max-md:px-2";
            return isExternal ? (
              <a key={link.label} href={link.href} className={className}>
                {link.label}
              </a>
            ) : (
              <Link prefetch={false} key={link.label} href={link.href} className={className}>
                {link.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* 카테고리별 정책 — /c/[slug] hub 4종 진입점 (Phase 2 A2 SEO).
          푸터에 두는 이유: 내부 링크 SEO + 사용자 발견성 확보, 헤더 5개 메인 메뉴는
          이미 빡빡해 추가 시 가독성 저하. */}
      <div className="mb-6">
        <div className="text-[12px] font-semibold tracking-[1px] text-grey-500 uppercase mb-2">
          카테고리별 정책
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_SLUGS.map((slug) => {
            const hub = CATEGORY_HUBS[slug];
            return (
              <Link prefetch={false} key={slug}
                href={`/c/${slug}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-grey-200 text-[13px] text-grey-700 hover:border-blue-400 hover:text-blue-600 no-underline transition-colors"
              >
                <span aria-hidden="true">{hub.emoji}</span>
                {hub.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* 데이터 신선도 — 활성 운영 시그널 (AdSense·검색 봇·사용자 신뢰 모두 ↑) */}
      <div className="inline-flex items-center gap-1.5 text-[12px] text-grey-600 mb-4 px-2.5 py-1 rounded-full bg-grey-50 border border-grey-100">
        <span>{ADSENSE_REVIEW_MODE
          ? "글마다 출처와 확인일을 적습니다. 수집 시각은 글의 검수일과 다릅니다."
          : `${freshness?.latest_at ? `최근 자료 수집: ${formatFreshness(freshness.minutes_ago)}` : "자료 수집 시각 확인 필요"} · 글별 출처 확인·편집 검수와 별개`}</span>
      </div>

      {/* 데이터 출처 + 공공누리 라이선스 — Pretendard 단일 톤
          (이전 EB Garamond italic catchline 폐기, 한국어 한 줄로 정체성 표현)
          2026-05-11: 데이터 출처를 외부 link 화 — AdSense 검수자가 직접 출처 확인 가능,
          신뢰성 시그널 강화. rel=noopener noreferrer 로 보안 유지. */}
      <div className="text-[13px] text-grey-600 leading-[1.7] mb-6">
        <p className="text-grey-700 font-medium mb-2">
          {ADSENSE_REVIEW_MODE
            ? "공식 출처를 기준으로 신청 판단에 필요한 내용을 정리합니다."
            : "공공 지원제도를 찾고 신청 전 확인할 질문을 정리합니다."}
        </p>
        <p>
          데이터 출처:{" "}
          <a href="https://www.gov.kr/portal/onestopSvc/subsidy" target="_blank" rel="noopener noreferrer" className="underline hover:text-grey-900">보조금24</a>{" "}·{" "}
          <a href="https://www.bokjiro.go.kr" target="_blank" rel="noopener noreferrer" className="underline hover:text-grey-900">복지로</a>{" "}·{" "}
          <a href="https://www.bizinfo.go.kr" target="_blank" rel="noopener noreferrer" className="underline hover:text-grey-900">기업마당</a>{" "}·{" "}
          <a href="https://www.semas.or.kr" target="_blank" rel="noopener noreferrer" className="underline hover:text-grey-900">소상공인진흥공단</a>{" "}·{" "}
          <a href="https://www.youthcenter.go.kr" target="_blank" rel="noopener noreferrer" className="underline hover:text-grey-900">온통청년</a>{" "}·{" "}
          <a href="https://www.data.go.kr" target="_blank" rel="noopener noreferrer" className="underline hover:text-grey-900">공공데이터포털</a>
        </p>
        <p>
          본 서비스는 정보 안내 목적이며, 실제 신청은 각 기관 공식 사이트에서 진행됩니다.
        </p>
        {!ADSENSE_REVIEW_MODE && (
          <p className="text-grey-700 mt-1">
            정책 뉴스 섹션에는 공공누리 자료와 외부 언론사 뉴스 링크가 함께 표시될 수 있습니다.
            정책브리핑 자료는 출처를 표시해 활용하고, 언론사 뉴스는 제목·요약·원문 링크 중심으로 안내합니다. 공공자료 출처:{" "}
            <a
              href="https://www.korea.kr"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-grey-900"
            >
              정책브리핑(korea.kr)
            </a>
          </p>
        )}
      </div>

      {/* 사업자 정보 — 전자상거래법 제13조 (신원정보) 표시 의무.
          12px 는 한국어로 너무 작아 노안·40·50대 가독성 떨어짐 → 13px 로 키움. */}
      <div className="pt-6 border-t border-grey-100 text-[13px] text-grey-600 leading-[1.8]">
        <div className="font-semibold text-grey-700 mb-1">사업자 정보</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span>
            상호 <strong className="text-grey-700">{BUSINESS_INFO.name}</strong>
          </span>
          <span>
            대표 <strong className="text-grey-700">{BUSINESS_INFO.ceo}</strong>
          </span>
          <span>
            사업자등록번호{" "}
            <strong className="text-grey-700">{BUSINESS_INFO.regNo}</strong>
          </span>
          <span>
            통신판매번호{" "}
            <strong className="text-grey-700">{BUSINESS_INFO.mailOrderNo}</strong>
          </span>
          <span>
            사업장 주소{" "}
            <strong className="text-grey-700">{BUSINESS_INFO.address}</strong>
          </span>
          <span>
            전화{" "}
            <a
              href={`tel:${BUSINESS_INFO.phone.replace(/-/g, "")}`}
              className="text-grey-700 hover:text-grey-900 underline"
            >
              {BUSINESS_INFO.phone}
            </a>
          </span>
          <span>
            이메일{" "}
            <a
              href={`mailto:${BUSINESS_INFO.email}`}
              className="text-grey-700 hover:text-grey-900 underline"
            >
              {BUSINESS_INFO.email}
            </a>
          </span>
          <span>
            호스팅서비스 제공자{" "}
            <strong className="text-grey-700">{BUSINESS_INFO.host}</strong>
          </span>
          <span>
            개인정보보호책임자{" "}
            <strong className="text-grey-700">{BUSINESS_INFO.dpo}</strong>{" "}
            (
            <a
              href={`mailto:${BUSINESS_INFO.email}`}
              className="text-grey-700 hover:text-grey-900 underline"
            >
              {BUSINESS_INFO.email}
            </a>
            )
          </span>
        </div>
        <div className="mt-3 text-grey-600">
          © 2026 {BUSINESS_INFO.name}. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
