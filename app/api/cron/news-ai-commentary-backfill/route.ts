// ============================================================
// /api/cron/news-ai-commentary-backfill — 신규 news 자체 해설 백필 (P2)
// ============================================================
// news_posts.ai_commentary IS NULL row 를 매일 채워 NewsCommentaryBox 가 항상
// 자체 콘텐츠를 노출하게 한다. AdSense "scaled content" 정책 방어 + selective
// noindex 해제 후보 확장 (isThin = !ai_commentary 해소).
//
// 스케줄: 매시간 :30 (vercel.json "30 * * * *"). 초기 KST 04:30 하루 1회였으나
//   backlog catch-up 위해 매시간으로 전환(commit 89a759a, 10%→80%).
// 처리량: news 100건/run (BATCH_CAP) × 시간당 = backlog 빠른 소진.
// 제미나이 인증 설정이 없으면 조회와 저장을 건너뜁니다.
// ============================================================

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateNewsCommentary } from "@/lib/news/ai-commentary";
import { authorizeCronRequest } from "@/lib/cron-auth";
import { sendOpsAlertTelegram } from "@/lib/notifications/telegram-ops-alert";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// 한 번에 최대 5건만 요청하고 공통 장애가 확인되면 다음 묶음은 시작하지 않습니다.
const BATCH_CAP = 100;
const CHUNK = 5;

type NewsRow = {
  id: string;
  title: string;
  summary: string | null;
  body: string;
  category: string | null;
  keywords: string[] | null;
};

type BackfillResult = {
  fetched: number;
  updated: number;
  // LLM 성공했지만 sanitize 실패해 "" sentinel 로 채워진 row (영구 미백필).
  // hub commentaryBackfillRatio 가 영원히 100% 못 가는 원인 가시화 (Major 2).
  sentinel_filled: number;
  llm_failed: number;
  update_failed: number;
  stop_reason?: string;
};

async function backfill(limit: number): Promise<BackfillResult> {
  const admin = createAdminClient();
  // 백필 대상: ai_commentary NULL + 분류 완료 (classified_at·summary 있음 = 가치 row).
  // press 카테고리 제외 (기존 비노출 정책). 인기 글 우선 (검수자 hit 확률 ↑).
  const { data: rows, error } = await admin
    .from("news_posts")
    .select("id, title, summary, body, category, keywords")
    .is("ai_commentary", null)
    .neq("category", "press")
    .not("summary", "is", null)
    .not("classified_at", "is", null)
    .not("body", "is", null)
    .order("view_count", { ascending: false, nullsFirst: false })
    .limit(limit);

  if (error) {
    console.warn(`[news-ai-commentary] select 실패:`, error.message);
    return { fetched: 0, updated: 0, sentinel_filled: 0, llm_failed: 0, update_failed: 0 };
  }
  if (!rows || rows.length === 0) {
    return { fetched: 0, updated: 0, sentinel_filled: 0, llm_failed: 0, update_failed: 0 };
  }

  let stopReason: string | undefined;
  let updated = 0;
  let sentinelFilled = 0;
  let llmFailed = 0;
  let updateFailed = 0;
  const list = rows as NewsRow[];
  for (let i = 0; i < list.length; i += CHUNK) {
    const chunk = list.slice(i, i + CHUNK);
    // 각 row try/catch 격리 — 일시 네트워크 예외가 Promise.all 전체 reject 시켜
    // 백필 중단되는 사고 방지 (정책 백필 1차 247건 크래시 교훈).
    await Promise.all(
      chunk.map(async (row) => {
        try {
          const result = await generateNewsCommentary({
            title: row.title,
            summary: row.summary,
            body: row.body,
            category: row.category,
            keywords: row.keywords,
          });
          // LLM 일시 실패 → sentinel 안 함 → 다음날 재시도.
          if (!result.llmOk) {
            llmFailed += 1;
            stopReason ??= result.stopReason;
            return;
          }
          // LLM 성공 → null/sanitize 실패 시 "" sentinel (부적합 row 매일 재과금 차단).
          // NewsCommentaryBox 는 "" falsy 로 보고 미표시.
          const value = result.commentary ?? "";
          const isSentinel = value === "";
          const { error: upErr } = await admin
            .from("news_posts")
            .update({ ai_commentary: value })
            .eq("id", row.id);
          if (upErr) {
            updateFailed += 1;
            console.error(
              `[news-ai-commentary] ${row.id} update 실패:`,
              upErr.message,
            );
          } else {
            updated += 1;
            if (isSentinel) sentinelFilled += 1;
          }
        } catch (e) {
          updateFailed += 1;
          console.error(
            `[news-ai-commentary] ${row.id} 예외:`,
            (e as Error).message,
          );
        }
      }),
    );
    if (stopReason) break;
  }
  return {
    fetched: list.length,
    ...(stopReason ? { stop_reason: stopReason } : {}),
    updated,
    sentinel_filled: sentinelFilled,
    llm_failed: llmFailed,
    update_failed: updateFailed,
  };
}

async function run() {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return NextResponse.json({ ok: true, skipped: "GEMINI_API_KEY 미설정" });
  }
  const result = await backfill(BATCH_CAP);
  const payload = { ok: !result.stop_reason, ...result };
  console.log("[news-ai-commentary] 결과:", JSON.stringify(payload));

  // 중단 시 조회만 한 기사는 실패율 계산에서 제외하고, 공통 장애는 별도로 알립니다.
  const totalFailed = result.llm_failed + result.update_failed;
  const attempted = result.updated + totalFailed;
  if (result.stop_reason || (attempted > 0 && totalFailed / attempted >= 0.5)) {
    const lines = [
      `뉴스 해설 작성 실패 ${totalFailed}/${attempted}건 (생성 ${result.llm_failed}건 / 저장 ${result.update_failed}건)`,
      "제미나이 인증키와 사용 한도, 저장 상태를 확인해 주세요.",
    ];
    try {
      await sendOpsAlertTelegram({
        subject: "뉴스 해설 작성 장애",
        message: lines.join("\n"),
      });
    } catch {
      // 알림 실패가 cron 을 깨지 않게.
    }
  }
  return NextResponse.json(payload);
}

export async function GET(request: Request) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;
  return run();
}

// 수동 trigger (어드민 cron-trigger 페이지)
export async function POST(request: Request) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;
  return run();
}
