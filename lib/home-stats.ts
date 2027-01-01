import { koreanDay } from "@/lib/policy/application-deadline";
import { cache } from "react";
import { readPublicProgramCounts, readPublicRegionCounts } from "@/lib/public-home-data";
import { hasSupabaseAnonEnv } from "@/lib/supabase/env";

export type ProgramCounts = {
  news_total: number;
  welfare_total: number;
  loan_total: number;
  today_new_welfare: number;
  today_new_loan: number;
  week_new_welfare: number;
  week_new_loan: number;
};

export type RegionCounts = Record<string, number>;

const EMPTY_COUNTS: ProgramCounts = {
  news_total: 0,
  welfare_total: 0,
  loan_total: 0,
  today_new_welfare: 0,
  today_new_loan: 0,
  week_new_welfare: 0,
  week_new_loan: 0,
};

// 2026-04-26 Supabase 외부 장애 응급 — RPC 호출에 5초 timeout + try/catch.
// hang 또는 throw 시 fallback (빈 결과) 반환. 504 사이클 차단.
const RPC_TIMEOUT_MS = 5000;

async function withTimeout<T>(
  promise: PromiseLike<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => { timer = setTimeout(() => resolve(fallback), ms); }),
    ]);
  } catch (e) {
    console.error("[home-stats] withTimeout caught error", e);
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// 누적·오늘·이번 주 신규 카운트. KST 기준.
export const getProgramCounts = cache(async (): Promise<ProgramCounts> => {
  if (!hasSupabaseAnonEnv()) return EMPTY_COUNTS;

  return withTimeout(readPublicProgramCounts(), RPC_TIMEOUT_MS, EMPTY_COUNTS);
});

// 시·도 + 전국 카운트. 공개 목록과 동일한 기준. RegionMap 용.
export const getWelfareRegionCounts = cache(async (): Promise<RegionCounts> => {
  if (!hasSupabaseAnonEnv()) return {};

  return withTimeout(readPublicRegionCounts(koreanDay()), RPC_TIMEOUT_MS, {});
});
