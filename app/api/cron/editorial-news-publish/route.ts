import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { authorizeCronRequest } from '@/lib/cron-auth';
import { runNewsPublication } from '@/lib/news-publication/run';
import { isExpiryRun } from '@/lib/news-publication/queue-status';
import { saveNewsRun } from '@/lib/news-publication/run-log';
import { callLLM } from '@/lib/llm/text';
import { newsToolFailure } from '@/lib/news-publication/tool-failure';

export const dynamic = 'force-dynamic';
export const maxDuration = 240;

// 운영 인증을 가진 담당자만 고정 문장으로 연결을 확인합니다. 기사·예약 기록은 건드리지 않습니다.
export async function POST(request: Request) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;
  const headers = { 'Cache-Control': 'no-store' };
  try {
    await callLLM({ provider: 'gemini', prompt: '연결 확인입니다. 확인이라고만 답하세요.', maxTokens: 8, timeoutMs: 15000 });
    return NextResponse.json({ connected: true, checkedAt: new Date().toISOString() }, { headers });
  } catch (error) {
    const failure = newsToolFailure(error);
    return NextResponse.json({ connected: false, checkedAt: new Date().toISOString(),
      reason: failure.reason, toolFailure: failure.detail }, { status: 502, headers });
  }
}

// 기존 예약 작업 인증을 사용합니다. 실행 결과에는 비공개 원문이나 키를 담지 않습니다.
export async function GET(request: Request) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;
  try {
    const result = await runNewsPublication(isExpiryRun() ? 'expiry' : 'regular');
    // 일부 화면 갱신이 실패해도 다른 주소와 이미 공개한 결과를 잃지 않습니다.
    const failedPaths: string[] = [];
    if (result.published) {
      for (const path of ['/', '/news', ...result.slugs.map(slug => `/news/${slug}`)]) {
        try { revalidatePath(path); } catch { failedPaths.push(path); }
      }
    }
    const runRecorded = await saveNewsRun(failedPaths.length ? { ...result, failedPaths } : result);
    // 내부 시도 내역과 보류 사유는 응답에서 제외합니다.
    const { shortSources, attempted, published, held, conflicts, slugs, stopReason } = result;
    return NextResponse.json({ shortSources, attempted, published, held, conflicts, slugs, stopReason, runRecorded,
      ...(failedPaths.length ? { refreshFailed: true } : {}) },
    { status: stopReason === 'failed' || failedPaths.length ? 500 : 200 });
  } catch {
    await saveNewsRun({ stopReason: 'failed' });
    return NextResponse.json({ error: '정책뉴스 자동 발행 작업에 실패했습니다.' }, { status: 500 });
  }
}
