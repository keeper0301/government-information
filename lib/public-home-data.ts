import { countRegion, matchesMapRegion } from "@/lib/welfare-listing";
import { POLICY_REGIONS } from "@/lib/policy-directory";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import type { ProgramCounts, RegionCounts } from "@/lib/home-stats";

/** 성공한 공개 집계만 저장합니다. 장애를 정상적인 0건으로 저장하지 않습니다. */
export const readPublicProgramCounts = unstable_cache(async (): Promise<ProgramCounts> => {
  const { data, error } = await createPublicClient().rpc("get_program_counts");
  if (error || !data) throw new Error("정책 통계 조회 실패", { cause: error });
  return data as ProgramCounts;
}, ["public-home-program-counts-v1"], { revalidate: 60 });

// 집계가 불완전하거나 한국 날짜가 달라졌을 때는 기존 개별 조회를 사용합니다.
const cachedRegionCounts = unstable_cache(async (today: string): Promise<RegionCounts> => {
  const { data, error } = await createPublicClient().rpc("public_welfare_region_groups")
    .abortSignal(AbortSignal.timeout(1500));
  if (error || data?.day !== today || !Array.isArray(data.groups) || !data.groups.length) {
    throw new Error("지도 집계 조회 실패", { cause: error });
  }
  const counts = Object.fromEntries(POLICY_REGIONS.map(name => [name, 0]));
  const seen = new Set<string | null>();
  let total = 0;
  for (const row of data.groups) {
    if (!Array.isArray(row) || row.length !== 2) throw new Error("지역 집계 형식 오류");
    const [label, n] = row;
    if ((label !== null && typeof label !== "string") || seen.has(label)
      || !Number.isSafeInteger(n) || n <= 0) throw new Error("지역 집계 값 오류");
    seen.add(label);
    total += n;
    // 복수 지역 공고는 각 대상 지역에서 한 번씩만 셉니다.
    for (const name of POLICY_REGIONS) {
      if (matchesMapRegion(name, label)) counts[name] += n;
    }
  }
  if (!Number.isSafeInteger(total) || total !== data.total) throw new Error("지역 집계 합계 불일치");
  return counts;
}, ["public-welfare-map-v1"], { revalidate: 60 });

// 개별 지역별로 성공한 집계만 저장하고 동시 요청을 제한합니다.
const cachedCount = unstable_cache(async (region: string, today: string) =>
  countRegion(createPublicClient(), region, today), ["home-region-v3"], { revalidate: 60 });

export async function readPublicRegionCounts(today: string): Promise<RegionCounts> {
  try {
    return await cachedRegionCounts(today);
  } catch {
    // 일괄 집계 장애로 정상 지역까지 사라지지 않도록 기존 경로로 전환합니다.
  }
  const result: RegionCounts = {};
  const pending = [...POLICY_REGIONS];
  async function worker() {
    while (pending.length) {
      const region = pending.shift()!;
      try { result[region] = await cachedCount(region, today); }
      catch { /* 실패한 지역만 건수 없이 링크를 유지합니다. */ }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return result;
}

export const readPublicLatestTimestamp = unstable_cache(async (): Promise<string | null> => {
  const client = createPublicClient();
  const responses = await Promise.all(["welfare_programs", "loan_programs", "news_posts"].map(table =>
    client.from(table).select("created_at").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ));
  if (responses.some(response => response.error)) throw new Error("자료 갱신 시각 조회 실패");
  const dates = responses.map(response => response.data?.created_at).filter((date): date is string => !!date);
  return dates.sort().at(-1) ?? null;
}, ["public-latest-timestamp-v1"], { revalidate: 60 });
