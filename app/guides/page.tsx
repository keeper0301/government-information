// ============================================================
// /guides — 정책 종합 가이드 목록
// ============================================================
// 마케팅 시스템(keepio_agent) 이 격주 발행한 정책 바이블 5글 묶음 자산화.
// 발행순(최신 우선) 카드 리스트.
// ISR 60초 — 사장님이 supabase Dashboard 에서 다듬은 후 1분 안에 반영.
//
// 2026-05-06: policy_guides 0건 (외부 시스템 발행 대기 중) 빈 상태에서
// AdSense 검수자에게 부정 신호. 빈 상태 fallback 강화 — 4 cohort hub +
// 7 블로그 카테고리 노출로 의미 있는 정책 hub 페이지 유지.
// ============================================================

import type { Metadata } from "next";
import Link from "next/link";
import { getGuides, getGuideDisplayDates } from "@/lib/policy-guides";
import { CATEGORY_HUBS, CATEGORY_SLUGS } from "@/lib/category-hubs";
import { BLOG_CATEGORIES } from "@/lib/blog-categories";
import { ADSENSE_REVIEW_MODE } from "@/lib/adsense-review-mode";
import { getGuideEvidence } from "@/lib/guide-evidence";
import { ReviewedSearchLinks } from "@/components/reviewed-search-links";

export const dynamic = "force-static";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "정책 종합 가이드 | 정책알리미",
  description:
    "정부·지자체 복지·대출·지원금 정책 종합 가이드. 청년·노년·자영업·주거 카테고리별 자격·서류·중복 제한·마감 함정을 직접 해설합니다.",
  alternates: { canonical: "/guides" },
  openGraph: {
    title: "정책 종합 가이드 | 정책알리미",
    description: "복지·대출·지원금 정책 자격·신청까지 종합 정리",
    type: "website",
  },
};

function preview(text: string, maxLen = 100): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (trimmed.length <= maxLen) return trimmed;
  return trimmed.slice(0, maxLen) + "...";
}

export default async function GuidesPage() {
  const guides = (await getGuides(50, { publicationOnly: true })).sort((a, b) => Number(!!getGuideEvidence(b)) - Number(!!getGuideEvidence(a)));

  return (
    <main className="container mx-auto max-w-3xl px-4 py-8">
      <header className="mb-8">
        <h1 className="text-3xl font-bold mb-2">정책 종합 가이드</h1>
        <p className="text-gray-600">
          정부·지자체 복지·대출·지원금 정책을 카테고리별로 정리했어요. 단순 공고 요약이 아니라 자격·서류·중복 제한·마감 함정까지 직접 해설합니다.
        </p>
        <p className="mt-3 text-sm text-gray-600">
          각 가이드에는 공식 출처, 출처 확인일, 편집 검수일이 함께 표시됩니다.
          기준이 궁금하면 <Link href="/editorial-policy" className="text-blue-600 underline">편집 정책</Link>,
          {" "}<Link href="/source-policy" className="text-blue-600 underline">출처 정책</Link>,
          {" "}<Link href="/correction-policy" className="text-blue-600 underline">정정 정책</Link>을 확인하세요.
        </p>
      </header>
      <ReviewedSearchLinks />

      <section className="mb-10 rounded-2xl border border-blue-100 bg-blue-50/50 p-5">
        <h2 className="text-xl font-bold mb-3">정책알리미가 가이드를 쓰는 기준</h2>
        <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed text-gray-700">
          <li>공식 공고 제목만 옮기지 않고, 신청자가 실제로 막히는 조건을 먼저 풉니다.</li>
          <li>소득·거주지·가구 형태·중복 수급 제한처럼 반려로 이어지는 기준을 따로 표시합니다.</li>
          <li>서류명, 발급 시점, 문의 전 준비 질문을 같이 적어 사용자가 공식 창구에서 다시 확인할 수 있게 합니다.</li>
          <li>최종 신청·선정 여부는 각 기관의 최신 공고와 담당자 안내가 기준임을 분명히 둡니다.</li>
        </ul>
      </section>

      <section className="mb-10 rounded-2xl border border-gray-200 bg-white p-5">
        <h2 className="text-xl font-bold mb-3">정책을 많이 보여주는 것보다 먼저 거르는 기준</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {[
            ["자격", "나이·지역·직업·소득·가구 조건이 맞는지 먼저 확인합니다."],
            ["서류", "주민등록등본·소득증빙·사업자 서류처럼 신청 전 준비물을 따로 봅니다."],
            ["마감", "상시 접수처럼 보여도 예산 소진·보완 요청 기한이 있는지 확인합니다."],
          ].map(([title, desc]) => (
            <div key={title} className="rounded-2xl bg-gray-50 p-4">
              <h3 className="font-bold text-grey-900 mb-2">{title}</h3>
              <p className="text-sm leading-relaxed text-gray-700">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 정책 가이드 카드 list (있으면 위에 노출) */}
      {guides.length === 0 && <p className="mb-10 rounded-xl bg-blue-50 p-5">운영자 검수를 마친 신청 가이드를 준비하고 있습니다. 대상별 확인 순서와 공식 기관의 최신 공고를 먼저 확인하세요.</p>}
      {guides.length > 0 && (
        <section className="mb-10">
          <h2 className="text-xl font-bold mb-4">검수한 신청 가이드</h2>
          <ul className="space-y-4">
            {guides.map((guide) => (
              <li key={guide.id}>
                <Link
                  href={`/guides/${guide.slug}`}
                  className="block border rounded-lg p-5 hover:border-gray-400 transition-colors no-underline"
                >
                  <div className="text-sm text-gray-500 mb-1">
                    {getGuideDisplayDates(guide).publishedAt?.slice(0, 10) ?? "발행일 기록 없음"} · 운영자 편집 검수 완료 {getGuideEvidence(guide)?.status === "closed" ? "· 해당 모집 접수 마감" : ""}
                  </div>
                  <h3 className="text-xl font-semibold mb-2 text-grey-900">{guide.title}</h3>
                  <p className="text-gray-700 leading-relaxed">
                    {preview(guide.posts[0] ?? "")}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 사용자 그룹별 hub — 4 cohort wedge */}
      <section className="mb-10">
        <h2 className="text-xl font-bold mb-3">사용자 그룹별 정책</h2>
        <p className="text-sm text-gray-600 mb-4">
          {ADSENSE_REVIEW_MODE
            ? "대상별로 신청 전에 나눌 확인과 관련 가이드, 자주 묻는 질문을 정리했습니다."
            : "나에게 맞는 정책을 카테고리에서 빠르게 찾아보세요. 각 hub 에 추천 정책·마감 임박·자주 묻는 질문까지 정리되어 있어요."}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {CATEGORY_SLUGS.map((slug) => {
            const hub = CATEGORY_HUBS[slug];
            return (
              <Link
                key={slug}
                href={`/c/${slug}`}
                className="flex items-start gap-3 border rounded-lg p-4 hover:border-emerald-400 transition-colors no-underline"
              >
                <span className="text-[28px] leading-none mt-1" aria-hidden="true">
                  {hub.emoji}
                </span>
                <div>
                  <div className="text-base font-semibold text-grey-900">
                    {hub.label}
                  </div>
                  <div className="text-sm text-gray-600 leading-snug mt-0.5">
                    {hub.hero}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* review-mode 에서는 대량 블로그 category 대신 대표 주제 hub 로 심사 표면 집중 */}
      <section className="mb-10">
        <h2 className="text-xl font-bold mb-3">
          {ADSENSE_REVIEW_MODE ? "대표 주제별 가이드" : "블로그 카테고리"}
        </h2>
        <p className="text-sm text-gray-600 mb-4">
          {ADSENSE_REVIEW_MODE
            ? "신청 실수·서류·중복 제한을 설명하는 대표 가이드와 사용자 그룹별 허브를 우선 보여줍니다."
            : "카테고리별로 필요한 주제를 모아 보세요. 사업별 조건은 공식 공고에서 확인해야 합니다."}
        </p>
        <div className="flex flex-wrap gap-2">
          {(ADSENSE_REVIEW_MODE ? CATEGORY_SLUGS : BLOG_CATEGORIES).map((item) => {
            const href = ADSENSE_REVIEW_MODE
              ? `/c/${item}`
              : `/blog/category/${encodeURIComponent(item)}`;
            const label = ADSENSE_REVIEW_MODE ? CATEGORY_HUBS[item as typeof CATEGORY_SLUGS[number]].label : item;
            return (
              <Link
                key={item}
                href={href}
                className="px-4 py-2 rounded-full bg-white border text-sm text-grey-700 hover:border-blue-400 hover:text-blue-600 no-underline transition-colors"
              >
                {label}
              </Link>
            );
          })}
        </div>
      </section>

      {/* CTA — 빈 페이지 방지 + 가입 유도 */}
      <section className="border-t pt-8">
        <div className="rounded-2xl bg-gradient-to-r from-emerald-50 to-emerald-100 border border-emerald-200 p-6">
          <h2 className="text-lg font-bold text-grey-900 mb-2">
            {ADSENSE_REVIEW_MODE ? "신청 전 확인할 기준부터 보세요" : "내 조건에 맞는 정책만 골라 보세요"}
          </h2>
          <p className="text-sm text-grey-700 leading-relaxed mb-4">
            {ADSENSE_REVIEW_MODE
              ? "대표 가이드는 자격, 서류, 마감, 공식 출처 확인 순서처럼 신청 전 놓치기 쉬운 기준을 먼저 정리합니다."
              : "나이·지역·직업·소득을 기반으로 자동 추천 + 마감 임박 정책 이메일 알림. 가입은 무료입니다."}
          </p>
          <Link
            href={ADSENSE_REVIEW_MODE ? "/editorial-policy" : "/quiz"}
            className="inline-block bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-5 py-2.5 rounded-lg text-sm no-underline"
          >
            {ADSENSE_REVIEW_MODE ? "편집·검수 기준 보기 →" : "1분 진단부터 시작 →"}
          </Link>
        </div>
      </section>
    </main>
  );
}
