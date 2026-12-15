"use server";

import { unstable_cache } from "next/cache";
import { createPublicClient } from "./supabase/public";
import { getRegionMatchPatterns } from "./regions";
import { WELFARE_EXCLUDED_FILTER } from "./listing-sources";
import { cleanPreferences, type PolicyCard } from "./app-policy-match";

// 공통 후보만 조회합니다. 개인 조건과 추천 순서는 서버로 전송하지 않습니다.
const readPool = unstable_cache(async (region: string, category: string, today: string, latestOnly: boolean) => {
  const client = createPublicClient();
  function baseQuery(scope: string) {
    let query = client.from("welfare_programs")
      .select("id,title,target,category,region,apply_start,apply_end,created_at,occupation_tags,age_tags,household_tags,household_target_tags,income_target_level")
      .not("source_code", "in", WELFARE_EXCLUDED_FILTER).is("duplicate_of_id", null)
      .or("apply_end.is.null,apply_end.gte." + today);
    if (category) query = query.eq("category", category);
    if (scope === "전국") query = query.or("region.eq.전국");
    else if (scope) query = query.or(getRegionMatchPatterns(scope).map(pattern => "region.ilike." + pattern + "%").join(","));
    return query;
  }
  async function read(scope: string) {
    const { data, error } = await baseQuery(scope).order("created_at", { ascending: false }).order("id").limit(60);
    if (error) throw new Error("추천 후보를 불러오지 못했습니다.");
    return data as (PolicyCard & { created_at: string })[];
  }
  const groups = await Promise.all((region && region !== "전국" ? [region, "전국"] : [region]).map(read));
  // 목록을 잘라낸 경우에만 대상별 대표 정책을 추가합니다. 알림은 신규 자료만 사용합니다.
  if (!latestOnly && groups.some(rows => rows.length === 60)) {
    const { data, error } = await client.rpc("app_policy_examples", {
      area_prefixes: region ? getRegionMatchPatterns(region) : [], field_name: category,
    });
    if (error || !Array.isArray(data)) throw new Error("대상별 정책을 불러오지 못했습니다.");
    const seen = new Set(groups.flat().map(card => card.id));
    const ids = data.map(row => row.id).filter(id => !seen.has(id));
    if (ids.length) {
      const extra = await baseQuery("").in("id", ids);
      if (extra.error) throw new Error("추천 정책을 불러오지 못했습니다.");
      groups.push(extra.data as typeof groups[number]);
    }
  }
  return [...new Map(groups.flat().map(card => [card.id, card])).values()];
}, ["app-policy-pool-v5"], { revalidate: 300 });

export async function policyPool(region: string, category: string, latestOnly = false) {
  const valid = cleanPreferences({ 지역: region, 분야: category });
  if ((valid.지역 ?? "") !== region || (valid.분야 ?? "") !== category) throw new Error("검색 조건을 확인하세요.");
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  return { cards: await readPool(region, category, today, latestOnly === true), today };
}
