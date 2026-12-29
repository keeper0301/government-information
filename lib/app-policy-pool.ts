"use server";

import { applicationCloseTime } from "./policy/application-deadline";
import { quarterlyPeriods } from "@/lib/policy/quarterly-periods";
import { verifiedClosure } from "./policy/verified-closure";
import { legacyPeriod } from "./app-policy-period";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "./supabase/public";
import { getRegionMatchPatterns } from "./regions";
import { WELFARE_EXCLUDED_FILTER } from "./listing-sources";
import { cleanPreferences, type PolicyCard } from "./app-policy-match";

type AlertDates = { published_at?: string | null; intakeVerified?: boolean };
type Candidate = PolicyCard & AlertDates & { source_url?: string | null; apply_method?: string | null; event_period?: string | null; source_id?: string | null; serv_id?: string | null; created_at: string; source_code: string; primary_period: string | null; period: string | null };

// 이전 수집분은 신청 기간이 원자료에만 남아 있다. 기존 날짜나 별도 공고 조건은 덮어쓰지 않는다.
function publicCard(row: Candidate, latestOnly: boolean) {
  const { apply_method, source_code, primary_period, period, ...card } = row;
  // 창업진흥원의 접수 전용 필드만 대체 근거로 인정합니다. 행사 기간은 사용하지 않습니다.
  if (!latestOnly) delete card.published_at;
  if (latestOnly && card.published_at === null && source_code === "kstartup") card.intakeVerified = true;
  delete card.event_period;
  delete card.source_url;
  delete card.source_id;
  delete card.serv_id;
  if (card.apply_start === null && card.apply_end === null) {
    Object.assign(card, legacyPeriod(source_code, primary_period, period));
  }
  // 신청 방법 원문은 서버에 두고 확인한 마감 시각만 전달합니다.
  const time = applicationCloseTime(card.apply_end, apply_method ?? null);
  if (time !== null && !quarterlyPeriods(row.id, row)) card.closesAt = time;
  return card;
}

// 행사 종료는 추천에서만 사용합니다. 접수 종료일로 저장하거나 알림을 취소하지 않습니다.
function pastEvent(card: Candidate, today: string) {
  if (card.source_code !== "smes" || typeof card.event_period !== "string") return false;
  const dates = card.event_period.trim().match(/^(20\d{6})\s*~\s*(20\d{6})$/);
  if (!dates || dates[1] > dates[2]) return false;
  const [start, end] = dates.slice(1).map(x => x.slice(0,4) + "-" + x.slice(4,6) + "-" + x.slice(6));
  return end < today && [start, end].every(value => {
    const day = new Date(value + "T00:00:00Z");
    return Number.isFinite(day.getTime()) && day.toISOString().slice(0,10) === value;
  });
}

// 공통 후보만 조회합니다. 개인 조건과 추천 순서는 서버로 전송하지 않습니다.
const readPool = unstable_cache(async (region: string, category: string, today: string, latestOnly: boolean) => {
  const client = createPublicClient();
  function baseQuery(scope: string) {
    let query = client.from("welfare_programs")
      .select("id,title,target,category,region,apply_start,apply_end,apply_method,created_at,published_at,occupation_tags,age_tags,household_tags,household_target_tags,income_target_level,source_url,source_id,serv_id,source_code,primary_period:raw_payload->>reqstDt,period:raw_payload->>reqstBeginEndDe,event_period:raw_payload->>eventBeginEndDe")
      .not("source_code", "in", WELFARE_EXCLUDED_FILTER).is("duplicate_of_id", null)
      .or("apply_end.is.null,apply_end.gte." + today);
    if (latestOnly) {
      // 오래된 일괄 수집분이 조회 한도 60건을 채우기 전에 한국 날짜로 먼저 거릅니다.
      const first = firstAlertDay(today);
      query = query.or(
        `and(published_at.gte.${first}T00:00:00+09:00,published_at.lte.${today}T23:59:59.999999+09:00),` +
        `and(published_at.is.null,source_code.eq.kstartup,apply_start.gte.${first},apply_start.lte.${today},apply_end.gte.${today})`
      );
    }
    if (category) query = query.eq("category", category);
    if (scope === "전국") query = query.or("region.eq.전국");
    else if (scope) {
      // 허용 목록에서 확인한 시도 이름만 사용한다. 쉼표는 지역 구분자다.
      const names = getRegionMatchPatterns(scope).join("|");
      query = query.filter("region", "match", "(^|,)[[:space:]]*(" + names + ")");
    }
    return query;
  }
  async function read(scope: string) {
    const { data, error } = await baseQuery(scope).order("created_at", { ascending: false }).order("id").limit(60);
    if (error) throw new Error("추천 후보를 불러오지 못했습니다.");
    return data as Candidate[];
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
  const unique = new Map<string, Candidate>();
  for (const card of groups.flat()) {
    if (pastEvent(card, today)) continue;
    if (verifiedClosure(card.id, card.source_code, card.source_id)) continue;
    const code = card.serv_id || card.source_id;
    const consistent = !card.serv_id || !card.source_id || card.serv_id === card.source_id;
    const key = card.source_code === "local-welfare" && consistent && code && /^WLF\d{8}$/.test(code)
      ? JSON.stringify([code, card.apply_start, card.apply_end]) : card.id;
    // 목록 요약보다 금액과 신청 절차가 있는 상세본을 먼저 보여준다.
    const previous = unique.get(key);
    if (!previous || (previous.title === card.title ? !!card.serv_id : card.created_at > previous.created_at))
      unique.set(key, card);
  }
  return [...unique.values()]
    .map(card => publicCard(card, latestOnly)).filter(card => !card.apply_end || card.apply_end >= today);
}, ["app-policy-pool-v12"], { revalidate: 300 });

function firstAlertDay(today: string) {
  return new Date(Date.parse(today + "T00:00:00Z") - 6 * 86400000).toISOString().slice(0, 10);
}

export async function policyPool(region: string, category: string, latestOnly = false) {
  const valid = cleanPreferences({ 지역: region, 분야: category });
  if ((valid.지역 ?? "") !== region || (valid.분야 ?? "") !== category) throw new Error("검색 조건을 확인하세요.");
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  return { cards: await readPool(region, category, today, latestOnly === true), today };
}
