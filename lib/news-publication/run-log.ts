import { createAdminClient } from '@/lib/supabase/admin';

// 기사별 최신 상태와 별도로 회차 내 예약 순서를 보존합니다. 재시도도 매번 새 항목입니다.
export interface NewsAttempt {
  sourceId: string;
  attemptedAt: string;
  stage: 'source' | 'preflight' | 'generation' | 'recheck' | 'article' | 'photo' | 'list' | 'publish';
  status: 'interrupted' | 'published' | 'held' | 'conflict';
  reason?: string;
  review?: { attempt: number; stage: string; status: string; reason?: string }[];
}

// 외부 오류 문구나 모델 응답을 복사하지 않고 정해진 분류만 남깁니다.
function reasonCode(message: unknown) {
  if (typeof message !== 'string') return 'other';
  if (message.includes('원문 문장을 길게')) return 'source_copy';
  if (message.includes('게시물 작성 당시 연령')) return 'writing_age';
  if (message.includes('연도는 원문')) return 'year';
  if (message.includes('원문에서 확인하지 못한 숫자')) return 'number';
  if (message.includes('원문이 변경')) return 'source_changed';
  if (message.includes('날짜와 공식 발표')) return 'source_date';
  if (message.includes('허가된 자료사진이 없')) return 'no_photo';
  if (message.includes('검수 기록이 부족')) return 'list_proof';
  if (message.includes('공개 저장에 실패')) return 'publish_save';
  if (message.includes('분량')) return 'length';
  return 'other';
}

// 최초 보류와 재작성 후 결과를 구분하되 초안·인용·오류 원문은 남기지 않습니다.
export function reviewSummary(audit: unknown): NewsAttempt['review'] {
  if (!audit || typeof audit !== 'object' || !('events' in audit) || !Array.isArray(audit.events)) return;
  return audit.events.flatMap(event => {
    if (![1, 2].includes(event?.attempt) || !['passed', 'held'].includes(event.status)
      || !['generation', 'draft', 'sourceState', 'caseClaims', 'facts', 'quality', 'contentDepth'].includes(event.stage)) return [];
    return [{ attempt: event.attempt, stage: event.stage, status: event.status,
      ...(event.status === 'held' ? { reason: reasonCode(event.reason) } : {}) }];
  });
}

export function holdReason(stage: NewsAttempt['stage'], error: unknown) {
  const code = reasonCode(error instanceof Error ? error.message : null);
  return code === 'other' ? stage + '_failed' : code;
}

// 기록 실패를 발행 실패로 바꾸지 않습니다.
export async function saveNewsRun(result: Record<string, unknown>) {
  try {
    const { error } = await createAdminClient().from('editorial_news_runs').insert({ result });
    return !error;
  } catch { return false; }
}
