// ============================================================
// 가-A1 — 실패한 cron 자동 1회 재시도.
// ============================================================
// 매시간 KST 22 분 (UTC :22) 실행 — daily cron 들 직후 시점.
// 1시간 안에 cron_failure_log 에 새로 기록된 일시적 실패만 재시도.
// occurrences > 3 (만성 버그) 또는 retry 매핑 없는 job 은 skip.

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAdminAction } from "@/lib/admin-actions";
import { authorizeCronRequest, getCronAuthorizationHeader } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SITE_BASE = "https://www.keepioo.com";

// job_name → cron path 매핑 (재시도 안전한 cron 만 등록).
// publish-blog 는 GitHub Actions 라 제외. 사용자 facing endpoint 만 재시도.
const JOB_TO_PATH: Record<string, string> = {
  "press-ingest": "/api/cron/press-ingest",
  "news-classify": "/api/cron/news-classify",
  "daily-digest": "/api/cron/daily-digest",
  "weekly-digest": "/api/cron/weekly-digest",
  "weekly-ops-digest": "/api/cron/weekly-ops-digest",
  "support-reminder": "/api/cron/support-reminder",
  "cancellation-followup": "/api/cron/cancellation-followup",
  "category-backfill": "/api/cron/category-backfill",
  "blog-quality-check": "/api/cron/blog-quality-check",
  "nps-invite": "/api/cron/nps-invite",
  "sentry-daily-summary": "/api/cron/sentry-daily-summary",
  "sns-publish-blog": "/api/cron/sns-publish-blog",
  "external-console-check": "/api/cron/external-console-check",
  "health-alert": "/api/cron/health-alert",
  "onboarding-reminder": "/api/cron/onboarding-reminder",
};

async function claimLocalRetry(admin: ReturnType<typeof createAdminClient>, message: string | null, seen: string) {
  const reason = message?.match(/^local-welfare: (지자체 복지 목록 응답 오류 50[234] \(1쪽, 일시 장애 재시도 가능\))$/)?.[1];
  if (!reason || !Number.isFinite(Date.parse(seen))) return false;
  // 오류 근거를 남기고 한 실행만 재시도권을 얻는다. 새 수집이 끝났다면 갱신하지 않는다.
  try {
    const { data, error } = await admin.from("source_fetch_log")
      .update({ last_error: reason + " · 재시도 접수" })
      .eq("source_code", "local-welfare").eq("last_error", reason).eq("last_collected_count", 0)
      .gte("last_fetched_at", new Date(Date.parse(seen) - 60_000).toISOString())
      .lte("last_fetched_at", seen).select("source_code").maybeSingle();
    return !error && !!data;
  } catch { return false; }
}

async function run() {
  const admin = createAdminClient();
  const authorizationHeader = getCronAuthorizationHeader();
  if (!authorizationHeader) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET 비밀값이 설정되지 않았습니다." },
      { status: 500 },
    );
  }

  const since1h = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  // 1h 안에 last_seen_at 인 + occurrences ≤ 3 (만성 버그 X)
  const { data, error } = await admin
    .from("cron_failure_log")
    .select("id, job_name, error_message, occurrences, last_seen_at")
    .gte("last_seen_at", since1h)
    .lte("occurrences", 3)
    .order("last_seen_at", { ascending: false })
    .limit(20);

  if (error) {
    return NextResponse.json(
      { ok: false, error: `query_failed: ${error.message}` },
      { status: 500 },
    );
  }

  const failures = (data ?? []) as Array<{
    id: number;
    job_name: string;
    error_message: string | null;
    occurrences: number;
    last_seen_at: string;
  }>;

  if (failures.length === 0) {
    return NextResponse.json({ ok: true, retried: 0 });
  }

  // 같은 job_name 중복 처리 방지 — 가장 최근 1건만
  const seen = new Set<string>();
  const targets = failures.filter((f) => {
    if (seen.has(f.job_name)) return false;
    seen.add(f.job_name);
    return true;
  });

  const results: Array<{
    job: string;
    status: number | "no_path" | "skipped" | "error";
    error?: string;
  }> = [];

  for (const f of targets) {
    const local = f.job_name === "collect[local-welfare] - 일부 소스 실패";
    const path = local ? "/api/collect?source=local-welfare" :
      Object.hasOwn(JOB_TO_PATH, f.job_name) ? JOB_TO_PATH[f.job_name] : null;
    // 첫 쪽에서 일시 장애로 끝난 최초 실행만 허용한다. 저장 중 실패는 다시 실행하지 않는다.
    if (local && (f.occurrences !== 1 || !await claimLocalRetry(admin, f.error_message, f.last_seen_at))) {
      results.push({ job: f.job_name, status: "skipped" });
      continue;
    }
    if (!path) {
      results.push({ job: f.job_name, status: "no_path" });
      continue;
    }
    try {
      const res = await fetch(`${SITE_BASE}${path}`, {
        method: "POST",
        ...(local ? { redirect: "error" as const } : {}),
        headers: { Authorization: authorizationHeader },
      });
      results.push({ job: f.job_name, status: res.status });
    } catch (e) {
      results.push({
        job: f.job_name,
        status: "error",
        error: (e as Error).message.slice(0, 80),
      });
    }
  }

  const retried = results.filter(r => typeof r.status === "number" || r.status === "error").length;
  try {
    await logAdminAction({
      actorId: null,
      action: "cron_retry_run",
      details: { failures_total: failures.length, retried, results },
    });
  } catch (e) {
    console.warn("[failed-cron-retry] audit 실패:", e);
  }

  return NextResponse.json({ ok: true, retried, results });
}

export async function GET(request: Request) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;
  return run();
}

export async function POST(request: Request) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;
  return run();
}
