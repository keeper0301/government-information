// ============================================================
// 정책 수집 API (레지스트리 기반)
// ============================================================
// lib/collectors/ 에 등록된 모든 컬렉터를 순차 실행.
// 각 컬렉터는 Collector 인터페이스를 구현 + AsyncGenerator 로 아이템 방출.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyCronFailure } from "@/lib/email";
import { auditCronRun } from "@/lib/ops/audit-cron-run";
import { authorizeCronRequest } from "@/lib/cron-auth";
import {
  getAllCollectors,
  runOneCollector,
  type CollectorResult,
} from "@/lib/collectors";

// 지자체 전체 목록 조회와 원문 검수·저장을 예약 작업의 5분 안에 끝낸다.
export const maxDuration = 240;

async function runCollectAndRespond(jobLabel: string, sourceFilter?: string[]) {
  try {
    const supabase = createAdminClient();
    const allCollectors = await getAllCollectors();

    // 예약 작업은 수집처별로 나누어 호출한다.
    const collectors =
      sourceFilter && sourceFilter.length > 0
        ? allCollectors.filter((c) => sourceFilter.includes(c.sourceCode))
        : allCollectors;

    // 수집처 이름이 잘못되면 빈 성공으로 처리하거나 전체를 호출하지 않는다.
    if (sourceFilter && (!sourceFilter.length ||
      sourceFilter.some(code => !collectors.some(c => c.sourceCode === code)))) {
      return NextResponse.json({ error: "수집처를 확인하세요" }, { status: 400 });
    }

    const results: Record<string, CollectorResult> = {};
    let totalCollected = 0;
    const failedSources: string[] = [];

    // 선택된 컬렉터 순차 실행 (보통 1~2개 — matrix 병렬 호출)
    for (const collector of collectors) {
      const r = await runOneCollector(supabase, collector);
      results[collector.sourceCode] = r;
      totalCollected += r.collected;
      // 전체 조회에서 설정하지 않은 수집처만 제외한다. 지정한 예약은 반드시 실행돼야 한다.
      const disabled = !sourceFilter && r.error === "disabled (env var 누락)";
      if ((r.error && !disabled) || r.errors > 0) {
        failedSources.push(`${collector.sourceCode}: ${r.error || "저장 실패 " + r.errors + "건"}`);
      }
    }

    // 일부 소스라도 실패하면 운영자 알림 (전체 fail 이 아니어도)
    if (failedSources.length > 0) {
      await notifyCronFailure(
        `${jobLabel} - 일부 소스 실패`,
        failedSources.join("\n"),
      );
    }

    // admin_actions audit — health-alert 의 collect_no_show 진단용 흔적.
    // GitHub Actions collect.yml 매일 KST 13:00 가동. vercel.json 에 없어
    // 흔적 자동 인지 어렵던 사고 차단 (2026-05-14 학습 #11).
    await auditCronRun("collect_run", {
      job: jobLabel,
      total: totalCollected,
      sources: Object.keys(results),
      failed_count: failedSources.length,
    });

    return NextResponse.json({
      timestamp: new Date().toISOString(),
      total: totalCollected,
      sources: results,
    }, { status: failedSources.length ? 422 : 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "알 수 없는 오류";
    await notifyCronFailure(jobLabel, message);
    return NextResponse.json(
      { error: "수집 실패", detail: message },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;

  const sourceParam = request.nextUrl.searchParams.get("source");
  const filter = sourceParam !== null
    ? sourceParam.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;
  return runCollectAndRespond(
    filter ? `collect[${filter.join(",")}]` : "collect (POST)",
    filter,
  );
}

export async function GET(request: NextRequest) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;

  const sourceParam = request.nextUrl.searchParams.get("source");
  const filter = sourceParam !== null
    ? sourceParam.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;
  return runCollectAndRespond(
    filter ? `collect[${filter.join(",")}]` : "collect (cron)",
    filter,
  );
}
