import { newsToolFailure } from "@/lib/news-publication/tool-failure";
import { sharedNewsFailure } from "@/lib/news-publication/queue-status";
import { logAdminAction } from "@/lib/admin-actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPressIngestCandidates } from "./filter";
import { classifyPressNews } from "./classify";
import {
  autoConfirmPendingPressCandidates,
  buildCandidateUpsert,
  buildFailedCandidateUpsert,
  getExistingPressCandidate,
  newsSourceUrl,
  type AutoConfirmLayerBreakdown,
} from "./candidates";
// 4 layer apply_url fallback — apply_url null 사례 자동 채움 (자동 confirm 률 ↑)
import { resolveApplyUrl } from "./url-fallback";

// 광역 보도자료 후보 cap — 적체 감지 시 동적 상향
// BASE_CAP × cron 3회/일 = 90건/일 capacity
// BOOSTED_CAP × 3회 = 150건/일 capacity (적체 spike 흡수)
// timeout margin: BOOSTED_CAP × 5초 = 250초 < maxDuration 300초
export const BASE_CAP = 30;
export const BOOSTED_CAP = 50;
const PROBE_LIMIT = 200; // cap 결정용 probe limit (실제 처리는 cap 만큼만)

// 자동 승인 cap — cron 당 최대 자동 confirm 건수
// 적체 큐가 있어도 한 번에 폭주하지 않도록 점진 해소.
// 50 × cron 3회/일 = 150건/일 자동 승인 가능 → 적체 100~150건도 1일 안에 해소.
export const AUTO_CONFIRM_CAP = 50;

/**
 * 후보 수에 따라 처리 cap 을 결정.
 * pure function — decideCap(N) 만 단위 테스트.
 */
export function decideCap(probedCount: number): number {
  return probedCount > BASE_CAP ? BOOSTED_CAP : BASE_CAP;
}

export type IngestResult = {
  candidates: number; // 후보 N건
  classified: number; // LLM 분류 성공 K건
  queued_pending: number;
  queued_skipped: number;
  queued_failed: number;
  skipped_existing: number;
  skipped_classify_error: number;
  /** 자동 승인 — apply_url 있어 즉시 welfare/loan 등록된 후보 수 */
  auto_confirmed: number;
  /** 자동 승인 중 4 layer fallback 으로 url 채운 후보 수 (분포 확인용) */
  auto_fallback_filled: number;
  /** Layer 별 회수 분포 — 운영 가시성 (사장님 광역 매핑 의존도 확인) */
  auto_layer_breakdown: AutoConfirmLayerBreakdown;
  /** 자동 승인 보류 — fallback 후에도 url 0 인 사례 (이론상 거의 0) */
  auto_skipped_no_url: number;
  errors: string[];
  stop_reason?: string;
};

// 메인 — cron 이 호출
export async function runAutoIngest(): Promise<IngestResult> {
  const result: IngestResult = {
    candidates: 0,
    classified: 0,
    queued_pending: 0,
    queued_skipped: 0,
    queued_failed: 0,
    skipped_existing: 0,
    skipped_classify_error: 0,
    auto_confirmed: 0,
    auto_fallback_filled: 0,
    auto_layer_breakdown: {
      llm: 0,
      body_urls: 0,
      body_regex: 0,
      province: 0,
      source_url: 0,
    },
    auto_skipped_no_url: 0,
    errors: [],
  };

  // 이미 처리된 자료는 조회 단계에서 제외합니다. 동시 실행으로 생긴 중복도 한도를 쓰지 않습니다.
  const probed = await getPressIngestCandidates(168, PROBE_LIMIT, true);
  const cap = decideCap(probed.length);
  const admin = createAdminClient();
  for (const c of probed) {
    if (result.candidates >= cap) break;
    if (await getExistingPressCandidate(c.id)) {
      result.skipped_existing++;
      continue;
    }

    // 조회 직후 숨김 처리되거나 본문이 사라진 자료를 영구 제외로 기록하지 않습니다.
    const { data: full, error } = await admin.from("news_posts")
      .select("body").eq("id", c.id).eq("is_hidden", false).maybeSingle();
    if (error || !full?.body?.trim()) {
      result.errors.push(`[${c.id}] 원문을 확인하지 못해 분류를 보류했습니다.`);
      continue;
    }
    const bodyText = full.body;
    result.candidates++;
    let row;
    try {
      const classified = await classifyPressNews({ title: c.title, summary: c.summary, body: bodyText });
      result.classified++;
      if (classified.is_policy) {
        const fallback = resolveApplyUrl({
          llmApplyUrl: classified.apply_url,
          bodyUrls: classified.body_urls ?? [],
          body: bodyText,
          ministry: c.ministry,
          sourceUrl: newsSourceUrl({ id: c.id, slug: c.slug }),
        });
        classified.apply_url = fallback.source === "source_url" ? null : fallback.url;
      }
      row = buildCandidateUpsert({ newsId: c.id, result: classified });
    } catch (e) {
      const failure = newsToolFailure(e);
      const shared = sharedNewsFailure({ toolFailure: failure.detail });
      if (shared) {
        result.stop_reason = shared;
        result.errors.push(failure.reason);
        return result;
      }
      result.skipped_classify_error++;
      result.errors.push(`[${c.id}] ${failure.reason}`);
      row = buildFailedCandidateUpsert({ newsId: c.id, title: c.title, error: failure.reason });
    }

    // 기사 번호의 고유 제약을 이용합니다. 다른 실행이 먼저 저장한 검토 결과는 변경하지 않습니다.
    const { error: saveError } = await admin.from("press_ingest_candidates").insert<typeof row>(row);
    if (saveError) {
      if (saveError.code === "23505") result.skipped_existing++;
      else result.errors.push(`[${c.id}] 후보 저장 실패`);
      continue;
    }
    if (row.status === "failed") {
      result.queued_failed++;
      continue;
    }
    if (row.status === "pending") result.queued_pending++;
    else result.queued_skipped++;
    try {
      await logAdminAction({
        actorId: null,
        action: "press_l2_classify",
        details: {
          news_id: c.id, ministry: c.ministry, title: row.title,
          status: row.status, program_type: row.program_type, category: row.category,
        },
      });
    } catch {
      result.errors.push(`[${c.id}] 분류 기록 저장 실패`);
    }
  }

  // 3) 자동 승인 — pending + apply_url 있는 후보를 cap 만큼 일괄 등록.
  // 적체 큐도 cron 마다 점진적으로 해소. apply_url 없는 후보는 사장님 수동 검토 대상으로 pending 유지.
  // confirm 도중 일부 실패해도 ingest 전체는 실패 처리하지 않음 (errors 에 누적).
  try {
    const auto = await autoConfirmPendingPressCandidates({ limit: AUTO_CONFIRM_CAP });
    result.auto_confirmed = auto.confirmed;
    result.auto_fallback_filled = auto.fallback_filled;
    result.auto_layer_breakdown = auto.layer_breakdown;
    result.auto_skipped_no_url = auto.skipped_no_url;
    if (auto.errors.length > 0) {
      result.errors.push(
        ...auto.errors.map((e) => `[${e.candidate_id}] auto-confirm: ${e.message}`),
      );
    }
  } catch (e) {
    result.errors.push(`auto-confirm: ${(e as Error).message}`);
  }

  return result;
}
