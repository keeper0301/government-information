import { koreanDay, programDeadline } from "@/lib/policy/application-deadline";
import { OpenRecommendation } from "@/components/policy/program-deadline";
import { REGION_ALIASES } from "@/lib/personalization/region-match";
import { LOAN_EXCLUDED_FILTER, WELFARE_EXCLUDED_FILTER } from "@/lib/listing-sources";
import { quarterlyDisplay, welfareEndFilter } from "@/lib/policy/quarterly-periods";
import { verifiedClosure } from "@/lib/policy/verified-closure";

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { UserSignals } from "@/lib/personalization/types";
import { RecommendLinkTracker } from "@/components/analytics/recommend-link-tracker";

// 시·군·구 이름만으로는 중구나 고성군의 관할을 알 수 없습니다.
// 첫 행정구역을 확인해 경기도 광주시를 광주광역시로 해석하지 않습니다.
function matchesProvince(value: string | null, region: string, district: string) {
  const address = value?.trim();
  if (!address || address.includes("전국")) return false;
  const aliases = Object.hasOwn(REGION_ALIASES, region) ? REGION_ALIASES[region] : [region];
  return aliases.some(alias => address === alias || address.startsWith(alias + district)
    || (address.startsWith(alias) && /^\s/.test(address.slice(alias.length))));
}

async function loadLocalPrograms(region: string, district: string) {
  const supabase = await createClient();
  const today = koreanDay();

  async function read(type: "welfare" | "loan") {
    const welfare = type === "welfare";
    const query = supabase.from(welfare ? "welfare_programs" : "loan_programs")
      .select("id,title,source,region,district,source_code,source_id,source_url,apply_start,apply_end,apply_method", { count: "exact" })
      .eq("district", district)
      .not("source_code", "in", welfare ? WELFARE_EXCLUDED_FILTER : LOAN_EXCLUDED_FILTER)
      .not("is_hidden", "is", true)
      .is("duplicate_of_id", null)
      .or(welfare ? welfareEndFilter(today) : `apply_end.gte.${today},apply_end.is.null`)
      .order("apply_end", { ascending: true, nullsFirst: false })
      .order("id");
    if (!welfare) query.not("title", "like", "[과거 상품]%");

    // 지역과 마감 시각을 확인하기 전에 5건으로 자르면 정상 후보도 사라집니다.
    const { data, error, count } = await query;
    if (error || !data || (count != null && count !== data.length)) return null;
    return data.flatMap(row => {
      if (row.district !== district || !matchesProvince(row.region, region, district)) return [];
      if (welfare && verifiedClosure(row.id, row.source_code, row.source_id)) return [];
      const quarter = welfare ? quarterlyDisplay(row) : null;
      const deadline = quarter?.deadline ?? programDeadline(row);
      if (deadline.isClosed) return [];
      return [{
        id: row.id, title: row.title, source: row.source, type,
        href: `/${type}/${row.id}`, closesAt: deadline.closesAt,
        apply_end: deadline.endDate, period: quarter?.label,
      }];
    });
  }

  const [welfare, loans] = await Promise.all([read("welfare"), read("loan")]);
  // 조회가 일부만 끝났을 때 틀린 총건수를 표시하지 않습니다.
  if (!welfare || !loans) return [];
  return [...welfare, ...loans].sort((a, b) =>
    (a.apply_end ?? "9999-12-31").localeCompare(b.apply_end ?? "9999-12-31"));
}

type Props = {
  signals: UserSignals;
};

export async function HomeLocalRecommend({ signals }: Props) {
  // district 미설정 → 섹션 숨김 (다른 사용자 화면 영향 0)
  if (!signals.district || !signals.region) return null;

  const candidates = await loadLocalPrograms(signals.region, signals.district);
  const totalCount = candidates.length;
  if (!totalCount) return null;
  const programs = candidates.slice(0, 5);

  return (
    <section className="rounded-2xl border border-blue-200 bg-blue-50/40 p-5 sm:p-6 shadow-lg">
      {/* 헤더 — 카드1(맞춤 정책)과 동일 패턴: 제목+건수 / 전체 보기.
          기존 uppercase tracking 한글 라벨(자간만 벌어져 어색) 제거(2026-06-03). */}
      <div className="flex items-end justify-between gap-3 mb-1">
        <h2 className="text-base sm:text-lg font-bold text-grey-900">
          🏛️ {signals.region} {signals.district}
          <span className="ml-2 text-xs max-md:text-[13px] text-grey-500 font-normal">
            {totalCount}건
          </span>
        </h2>
        <Link
          href={`/recommend?district=${encodeURIComponent(signals.district)}`}
          className="text-xs max-md:text-[13px] text-blue-500 hover:text-blue-600 underline whitespace-nowrap"
        >
          전체 보기 →
        </Link>
      </div>
      <p className="mb-4 text-[13px] leading-[1.5] text-grey-600">
        내 지역 정책 중 마감일이 가까운 순서로 보여드려요.
      </p>

      <ul className="space-y-2">
        {programs.map((p) => (
          <OpenRecommendation key={p.href} closesAt={p.closesAt}>
            <RecommendLinkTracker
              programId={p.id}
              programTable={p.type === "welfare" ? "welfare_programs" : "loan_programs"}
              eventType="home_recommend_click"
              sourcePage="/"
              href={p.href}
              className="flex items-center justify-between gap-2 rounded-lg bg-white border border-grey-200 px-3 py-2 hover:border-blue-300 no-underline"
            >
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-grey-900 truncate">
                  {p.title}
                </div>
                <div className="text-[11px] text-grey-500 mt-0.5">
                  {p.type === "welfare" ? "복지" : "정책자금"}
                  {p.source ? ` · ${p.source}` : ""}
                  {p.period ? ` · ${p.period}` : p.apply_end ? ` · 마감 ${p.apply_end}` : ""}
                </div>
              </div>
              <span className="text-blue-600 text-sm whitespace-nowrap">→</span>
            </RecommendLinkTracker>
          </OpenRecommendation>
        ))}
      </ul>

      <p className="mt-3 text-[11px] text-grey-500">
        매일 새 보도자료에서 자동 수집됩니다.
      </p>
    </section>
  );
}
