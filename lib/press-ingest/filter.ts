import { createAdminClient } from "@/lib/supabase/admin";

// 지자체 수집기의 출처로 관할을 확인합니다. 기관명이 양산시청, 강동구청이어도 포함합니다.
const WEEK = 168;
const signals = ["지원금", "보조금", "바우처", "수당", "환급", "지원사업", "모집", "신청", "접수"]
  .flatMap(word => [`title.ilike.%${word}%`, `summary.ilike.%${word}%`]).join(",");
const fields = "id, title, summary, ministry, source_outlet, published_at, slug";

export type PressIngestCandidate = {
  id: string;
  title: string;
  summary: string | null;
  ministry: string | null;
  source_outlet: string | null;
  published_at: string;
  slug: string;
};

function officialQuery(hours: number, unprocessed: boolean, countOnly = false) {
  const now = Date.now();
  const since = new Date(now - hours * 3600000).toISOString();
  // 연결된 기록이 있는 자료는 승인·거절·보류 여부와 관계없이 한도 적용 전에 제외합니다.
  const columns = (countOnly ? "id" : fields) + (unprocessed ? ",press_ingest_candidates()" : "");
  const query = createAdminClient().from("news_posts")
    .select(columns, countOnly ? { count: "exact", head: true } : {})
    .like("source_code", "local-press-%").eq("license", "KOGL-Type1")
    .eq("is_hidden", false).filter("body", "match", "\\S")
    .gte("published_at", new Date(now - WEEK * 3600000).toISOString())
    .lte("published_at", new Date(now).toISOString())
    .or(`published_at.gte.${since},created_at.gte.${since}`).or(signals);
  return unprocessed ? query.is("press_ingest_candidates", null) : query;
}

export async function getPressIngestCandidates(hours = 24, limit = 50, unprocessed = false) {
  const query = (priority: boolean) => {
    const rows = officialQuery(hours, unprocessed);
    if (priority) rows.or("title.ilike.%신청%,title.ilike.%접수%,title.ilike.%모집%");
    // 예약 분류는 7일 범위에서 먼저 빠질 자료부터, 관리자 목록은 최근 수집부터 보여 줍니다.
    return rows.order(unprocessed ? "published_at" : "created_at", { ascending: unprocessed })
      .order("id").limit(limit);
  };
  const groups = await Promise.all(unprocessed ? [query(true), query(false)] : [query(false)]);
  const candidates = new Map<string, PressIngestCandidate>();
  for (const { data, error } of groups) {
    if (error) throw new Error("지자체 원문 후보를 조회하지 못했습니다.");
    for (const row of (data ?? []) as unknown as PressIngestCandidate[]) candidates.set(row.id, row);
  }
  return [...candidates.values()].slice(0, limit);
}

// 요약만 제공되는 언론 기사는 관리자 발굴 목록에서만 보여 줍니다.
export async function getPressDiscovery(hours: number): Promise<PressIngestCandidate[]> {
  const now = Date.now();
  const { data, error } = await createAdminClient().from("news_posts")
    .select(fields).eq("license", "naver-news-api").like("source_code", "naver-news-%")
    .eq("is_hidden", false).gte("published_at", new Date(now - hours * 3600000).toISOString())
    .lte("published_at", new Date(now).toISOString()).or(signals)
    .order("published_at", { ascending: false }).limit(30);
  if (error) throw new Error("참고용 언론 기사를 조회하지 못했습니다.");
  return data ?? [];
}

export type PressIngestKpi = {
  candidates_24h: number;
  unclassified_24h: number;
  manual_registered_24h: number;
  llm_classify_24h: number;
  l2_pending: number;
};

export async function getPressIngestKpi(): Promise<PressIngestKpi> {
  const admin = createAdminClient();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [
    candidatesRes, unclassifiedRes,
    registeredRes,
    manualClassifyRes,
    l2ClassifyRes,
    pendingRes,
  ] = await Promise.all([
    officialQuery(24, false, true), officialQuery(24, true, true),
    // 24h 사장님 수동 등록 — admin_actions.manual_program_create 중
    // details.kind != 'press_classify' (LLM 호출만 한 경우 제외)
    admin
      .from("admin_actions")
      .select("id", { count: "exact", head: true })
      .eq("action", "manual_program_create")
      .gte("created_at", since24h)
      .not("details->>kind", "eq", "press_classify"),
    // 24h 수동 AI 분류
    admin
      .from("admin_actions")
      .select("id", { count: "exact", head: true })
      .eq("action", "manual_program_create")
      .gte("created_at", since24h)
      .eq("details->>kind", "press_classify"),
    // 24h cron L2 분류
    admin
      .from("admin_actions")
      .select("id", { count: "exact", head: true })
      .eq("action", "press_l2_classify")
      .gte("created_at", since24h),
    // 현재 confirm 대기 L2 후보
    admin
      .from("press_ingest_candidates")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
  ]);

  if (candidatesRes.error || unclassifiedRes.error) throw new Error('원문 후보 수를 확인하지 못했습니다.');

  return {
    candidates_24h: candidatesRes.count ?? 0,
    unclassified_24h: unclassifiedRes.count ?? 0,
    manual_registered_24h: registeredRes.count ?? 0,
    llm_classify_24h: (manualClassifyRes.count ?? 0) + (l2ClassifyRes.count ?? 0),
    l2_pending: pendingRes.count ?? 0,
  };
}

// ─── 7일 자동 등록 추세 (일별 카운트) ───
// "오늘 자동 등록 작동했나?" 한눈에 + 추세 시각화.

export type AutoIngestDay = {
  day: string; // 'YYYY-MM-DD' (KST 기준)
  count: number;
};

export async function getAutoIngestTrend(days: number = 7): Promise<AutoIngestDay[]> {
  const admin = createAdminClient();
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await admin
    .from("admin_actions")
    .select("created_at")
    .eq("action", "press_l2_confirm")
    .gte("created_at", since);

  if (error || !data) {
    console.warn("[press-ingest:trend] 조회 실패:", error?.message);
    return [];
  }

  // 최근 N일을 KST 기준으로 day key 생성 → 카운트 0 인 날도 표시.
  const byDay = new Map<string, number>();
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = d.toLocaleDateString("ko-KR", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    byDay.set(key, 0);
  }
  for (const row of data) {
    const key = new Date(row.created_at).toLocaleDateString("ko-KR", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    if (byDay.has(key)) {
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    }
  }
  return Array.from(byDay, ([day, count]) => ({ day, count }));
}

// ─── 자동 confirm 운영 통계 (Layer 의존도) ───
// /admin/press-ingest 페이지 KPI 카드 + daily-digest SMS 에 노출.

import { PROVINCE_DEFAULT_URLS } from "./province-default-urls";

export type PressAutoConfirmStats = {
  /** 24시간 자동 등록 건수 (admin_actions actor_id IS NULL) */
  auto_confirmed_24h: number;
  /** 7일 자동 등록 건수 */
  auto_confirmed_7d: number;
  /** 광역 매핑 fallback 의존도 (%) — 7일 confirmed 후보의 apply_url 중 PROVINCE_DEFAULT_URLS 일치 비율.
   *  높으면 LLM 추출률이 낮다는 신호 → prompt 재검토 또는 광역 sub-path 정밀화 필요. */
  province_dependency_pct: number;
  /** LOW tier 사장님 검수 7일 confirmed (사고 가이드: tier 튜닝 결정 input) */
  low_confirmed_7d: number;
  /** LOW tier 사장님 검수 7일 rejected */
  low_rejected_7d: number;
  /** LOW confirmRate (decided 중 confirmed %) — < 30% LLM 정확 / > 50% LLM 보수적 */
  low_confirm_rate_7d: number;
  /** lowConfirmRate 해석 힌트 (4 enum) — UI/SMS 자동 안내 */
  low_confirm_rate_hint:
    | "자동 결정 포함 — 사람 검수 표본 별도 확인"
    | "데이터 부족"
    | "LLM 정확 — 현 상태 유지"
    | "관찰 중"
    | "LLM 보수적 — AUTO_CONFIRM_TIER_FLOOR=low 검토";
};

export async function getPressAutoConfirmStats(): Promise<PressAutoConfirmStats> {
  const admin = createAdminClient();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [conf24, conf7d, recent7d, lowConfirmed, lowRejected] = await Promise.all([
    admin
      .from("admin_actions")
      .select("id", { count: "exact", head: true })
      .eq("action", "press_l2_confirm")
      .is("actor_id", null)
      .gte("created_at", since24h),
    admin
      .from("admin_actions")
      .select("id", { count: "exact", head: true })
      .eq("action", "press_l2_confirm")
      .is("actor_id", null)
      .gte("created_at", since7d),
    admin
      .from("press_ingest_candidates")
      .select("classified_payload")
      .eq("status", "confirmed")
      .is("confirmed_by", null)
      .gte("confirmed_at", since7d),
    // LOW 결정 시각 기준 7d. 자동 승인·정리도 포함하므로 사람 검수 표본과 다릅니다.
    admin
      .from("press_ingest_candidates")
      .select("id", { count: "exact", head: true })
      .eq("confidence_tier", "low")
      .eq("status", "confirmed")
      .gte("confirmed_at", since7d),
    admin
      .from("press_ingest_candidates")
      .select("id", { count: "exact", head: true })
      .eq("confidence_tier", "low")
      .eq("status", "rejected")
      .gte("rejected_at", since7d),
  ]);

  // 광역 매핑 의존도 — apply_url 이 PROVINCE_DEFAULT_URLS 의 value 와 정확히 일치하는 비율
  const provinceUrls = new Set(Object.values(PROVINCE_DEFAULT_URLS));
  const recent = (recent7d.data ?? []) as Array<{
    classified_payload: { apply_url?: string | null } | null;
  }>;
  const total = recent.length;
  let provinceCount = 0;
  for (const r of recent) {
    const url = r.classified_payload?.apply_url;
    if (url && provinceUrls.has(url)) provinceCount += 1;
  }
  const province_dependency_pct =
    total === 0 ? 0 : Math.round((provinceCount / total) * 100);

  // LOW tier 검수 결과 — 메모리 가이드 (project_press_tier_1week_monitoring_2026_05_10):
  // 자동 정리·승인이 섞인 비율로 LLM 정확도나 기준 완화를 추천하지 않습니다.
  const low_confirmed_7d = lowConfirmed.count ?? 0;
  const low_rejected_7d = lowRejected.count ?? 0;
  const lowDecided7d = low_confirmed_7d + low_rejected_7d;
  const low_confirm_rate_7d =
    lowDecided7d > 0 ? Math.round((low_confirmed_7d / lowDecided7d) * 100) : 0;
  const low_confirm_rate_hint: PressAutoConfirmStats["low_confirm_rate_hint"] =
    lowDecided7d < 5
      ? "데이터 부족"
      : "자동 결정 포함 — 사람 검수 표본 별도 확인";

  return {
    auto_confirmed_24h: conf24.count ?? 0,
    auto_confirmed_7d: conf7d.count ?? 0,
    province_dependency_pct,
    low_confirmed_7d,
    low_rejected_7d,
    low_confirm_rate_7d,
    low_confirm_rate_hint,
  };
}

// ─── 최근 L2 승인 등록된 정책 N건 (welfare + loan 통합) ───
// 사장님이 "정말 자동으로 들어왔는지" 한눈에 확인. 사이트 detail 직링.

export type RecentAutoRow = {
  id: string;
  table: "welfare" | "loan";
  title: string;
  region: string | null;
  category: string | null;
  createdAt: string;
};

export async function getRecentAutoIngestRows(limit: number = 5): Promise<RecentAutoRow[]> {
  const admin = createAdminClient();

  // welfare + loan 양쪽 fetch 후 시간순 merge — 양 테이블이 작아 N+1 비용 무시 가능.
  const [welfareRes, loanRes] = await Promise.all([
    admin
      .from("welfare_programs")
      .select("id, title, region, category, created_at")
      .eq("source_code", "press_l2_confirm")
      .order("created_at", { ascending: false })
      .limit(limit),
    admin
      .from("loan_programs")
      .select("id, title, category, created_at")
      .eq("source_code", "press_l2_confirm")
      .order("created_at", { ascending: false })
      .limit(limit),
  ]);

  const merged: RecentAutoRow[] = [];
  for (const r of welfareRes.data ?? []) {
    merged.push({
      id: r.id,
      table: "welfare",
      title: r.title,
      region: r.region,
      category: r.category,
      createdAt: r.created_at,
    });
  }
  for (const r of loanRes.data ?? []) {
    merged.push({
      id: r.id,
      table: "loan",
      title: r.title,
      region: null,
      category: r.category,
      createdAt: r.created_at,
    });
  }

  return merged
    .sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1))
    .slice(0, limit);
}
