import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyCronFailure } from "@/lib/email";
import { authorizeCronRequest } from "@/lib/cron-auth";

export const maxDuration = 60;

// 만료 현황만 확인한다. 저장함과 공유 주소를 유지하기 위해 정책을 삭제하지 않는다.
const RETENTION_DAYS = 30;
const BATCH_LIMIT = 200;

type CleanupResult =
  | {
      mode: "dry_run";
      cutoff_date: string;
      retention_days: number;
      welfare_count: number;
      loan_count: number;
      total: number;
      welfare_sample: { title: string; apply_end: string | null }[];
      loan_sample: { title: string; apply_end: string | null }[];
      hit_batch_limit: boolean;
    }
  | {
      mode: "executed";
      cutoff_date: string;
      retention_days: number;
      welfare_deleted: number;
      loan_deleted: number;
      bookmarks_removed: number;
      alarms_removed: number;
      deliveries_removed: number;
      blogs_nullified: number;
      batch_limit: number;
      hit_batch_limit: boolean;
      note: string;
    };

async function runCleanup(dryRun: boolean): Promise<CleanupResult> {
  const admin = createAdminClient();
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - RETENTION_DAYS);
  const cutoffStr = cutoffDate.toISOString().split("T")[0];

  // 1) 만료 정책 후보 조회 — 오래된 순으로 (제일 먼저 만료된 것부터 정리)
  const [welfareResult, loanResult] = await Promise.all([
    admin
      .from("welfare_programs")
      .select("title, apply_end")
      .lt("apply_end", cutoffStr)
      .order("apply_end", { ascending: true })
      .limit(BATCH_LIMIT),
    admin
      .from("loan_programs")
      .select("title, apply_end")
      .lt("apply_end", cutoffStr)
      .order("apply_end", { ascending: true })
      .limit(BATCH_LIMIT),
  ]);

  if (welfareResult.error) {
    throw new Error(`welfare 조회 실패: ${welfareResult.error.message}`);
  }
  if (loanResult.error) {
    throw new Error(`loan 조회 실패: ${loanResult.error.message}`);
  }

  const expiredWelfare = welfareResult.data ?? [];
  const expiredLoan = loanResult.data ?? [];
  const hitBatchLimit =
    expiredWelfare.length === BATCH_LIMIT || expiredLoan.length === BATCH_LIMIT;

  if (dryRun) {
    return {
      mode: "dry_run",
      cutoff_date: cutoffStr,
      retention_days: RETENTION_DAYS,
      welfare_count: expiredWelfare.length,
      loan_count: expiredLoan.length,
      total: expiredWelfare.length + expiredLoan.length,
      welfare_sample: expiredWelfare.slice(0, 5).map((w) => ({
        title: w.title,
        apply_end: w.apply_end,
      })),
      loan_sample: expiredLoan.slice(0, 5).map((l) => ({
        title: l.title,
        apply_end: l.apply_end,
      })),
      hit_batch_limit: hitBatchLimit,
    };
  }

  // 2) Dangling pointer 정리 — program_id 가 곧 dangling 될 4 테이블
  return {
    mode: "executed",
    cutoff_date: cutoffStr,
    retention_days: RETENTION_DAYS,
    welfare_deleted: 0,
    loan_deleted: 0,
    bookmarks_removed: 0,
    alarms_removed: 0,
    deliveries_removed: 0,
    blogs_nullified: 0,
    batch_limit: BATCH_LIMIT,
    hit_batch_limit: hitBatchLimit,
    note: "만료 현황만 확인했습니다. 정책과 관련 기록은 보존합니다.",
  };
}

// GET — dry-run (DB 변경 X). 카운트 + 샘플 5건 반환.
export async function GET(request: NextRequest) {
  const auth = authorizeCronRequest(request);
  if (auth) return auth;
  try {
    const result = await runCleanup(true);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "알 수 없는 오류";
    return NextResponse.json(
      { error: "dry-run 실패", detail: message },
      { status: 500 },
    );
  }
}

// POST — 실제 삭제. 실패 시 운영자 이메일 알림.
export async function POST(request: NextRequest) {
  const auth = authorizeCronRequest(request);
  if (auth) return auth;
  try {
    const result = await runCleanup(false);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "알 수 없는 오류";
    try {
      await notifyCronFailure("cleanup-expired-programs", message);
    } catch (notifyErr) {
      console.error("[cleanup] notifyCronFailure 실패:", notifyErr);
    }
    return NextResponse.json(
      { error: "cleanup 실패", detail: message },
      { status: 500 },
    );
  }
}
