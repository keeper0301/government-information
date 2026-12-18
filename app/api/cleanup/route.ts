import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentMinAllowedYear } from "@/lib/utils";
import { notifyCronFailure } from "@/lib/email";
import { authorizeCronRequest } from "@/lib/cron-auth";

const RETENTION_DAYS = 180; // 기존 응답의 만료 기준일 계산에만 사용
// news_posts 는 published_at 기준 retention. 네이버 광역별 cron 17개가 매일
// 1,000~2,000건 upsert 추정 → 90일 retention 으로 10~20만건 안에 안정화.
// 90일은 keepioo 사용자에게 의미 있는 "최근 정책 뉴스" 범위와 DB 사이즈
// (Supabase 무료 500MB) 균형점.
const NEWS_RETENTION_DAYS = 90;
type AdminClient = ReturnType<typeof createAdminClient>;

// 90일 이상 오래된 news_posts 삭제. FK 의존성 없어 단순 DELETE.
// PostgREST 한 번에 1,000행 제한 → 반복 호출.
async function deleteOldNews(supabase: AdminClient): Promise<{ deleted: number; errors: string[] }> {
  const cutoff = new Date(Date.now() - NEWS_RETENTION_DAYS * 24 * 60 * 60 * 1000)
    .toISOString();
  let deleted = 0;
  const errors: string[] = [];
  // 안전 마진 — 한 cron 실행에 최대 10,000건만 삭제 (보통 일 1~2천건 추가
  // 만큼만 만료되니 충분). 더 많으면 다음날로 미룸.
  for (let attempt = 0; attempt < 10; attempt++) {
    const { count, error } = await supabase
      .from("news_posts")
      .delete({ count: "exact" })
      .lt("published_at", cutoff)
      .limit(1000);
    if (error) {
      errors.push(`news batch ${attempt}: ${error.message}`);
      break;
    }
    if (!count) break;
    deleted += count;
    if (count < 1000) break; // 더 이상 없음
  }
  return { deleted, errors };
}

// 핵심 청소 로직 (POST/GET 공용)
async function runCleanup() {
  const supabase = createAdminClient();
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];
  const minYear = currentMinAllowedYear();

  // 휴대폰 저장과 외부 공유 주소는 서버에서 모두 확인할 수 없어 정책 원본을 보존한다.
  const newsResult = await deleteOldNews(supabase);
  const allErrors = newsResult.errors;

  return {
    timestamp: new Date().toISOString(),
    cutoff_date: cutoff,
    min_year: minYear,
    welfare_deleted: 0,
    loans_deleted: 0,
    news_deleted: newsResult.deleted,
    alarms_deleted: 0,
    batch_errors: allErrors.length,
    error_detail: allErrors.slice(0, 10),
  };
}

async function runCleanupAndRespond(jobLabel: string) {
  try {
    const result = await runCleanup();

    // 배치 단위 DELETE 실패가 1건이라도 있으면 운영자 알림.
    // P3-B dedupe 가 같은 에러 24h 1통으로 제한.
    if (result.batch_errors > 0) {
      await notifyCronFailure(
        `${jobLabel} - 배치 DELETE 실패 ${result.batch_errors}건`,
        result.error_detail.join("\n"),
      );
    }

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "알 수 없는 오류";
    await notifyCronFailure(jobLabel, message);
    return NextResponse.json({ error: "정리 실패", detail: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authError = authorizeCronRequest(request);
  if (authError) return authError;
  return runCleanupAndRespond("cleanup (POST)");
}

export async function GET(request: NextRequest) {
  const authError = authorizeCronRequest(request);
  if (authError) return authError;
  return runCleanupAndRespond("cleanup (cron)");
}
