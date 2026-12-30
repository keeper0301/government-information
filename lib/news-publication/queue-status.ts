// 조회 시점의 상태이며 예약 실행이 실제 호출됐다는 증거는 아닙니다.
const LABELS: Record<string, string> = {
  credit_exhausted: '작성 서비스 잔액 소진으로 이번 실행을 중단했습니다. 결제 잔액을 확인해 주세요.',
  insufficient_quota: '작성 서비스 사용 한도 부족으로 이번 실행을 중단했습니다. 잔액과 한도 설정을 확인해 주세요.',
  authentication: '작성 서비스 인증 실패로 이번 실행을 중단했습니다. 운영 인증 설정을 확인해 주세요.',
  permission: '작성 서비스 권한 오류로 이번 실행을 중단했습니다. 운영 계정 권한을 확인해 주세요.',
  rate_or_quota: '작성 서비스 요청 제한으로 이번 실행을 중단했습니다. 다음 예약 실행에서 상태를 다시 확인합니다.',
  rate_limited: '작성 서비스의 요청 속도 제한으로 이번 실행을 중단했습니다. 다음 예약 실행에서 상태를 다시 확인합니다.',
  daily_limit: '오늘 공개 한도 3편을 채웠습니다.',
  processing: '다른 후보의 검사와 저장이 끝나기를 기다립니다.',
  ready: '다음 정상 예약 실행에서 검사할 후보가 있습니다.',
  attempt_limit: '오늘 새 후보 검사 한도 12건을 채웠습니다.',
  retry_wait: '보류 후보의 재시도 시각을 기다리고 있습니다.',
  no_candidates: '현재 조건에 맞는 새 후보가 없습니다.',
  outside_window: '만료 전 재검수 시간이 아닙니다.',
  time_budget: '이번 실행의 처리 시간을 사용해 다음 정상 실행으로 넘겼습니다.',
  candidate_limit: '이번 실행의 후보 처리 횟수를 채웠습니다.',
  failed: '실행 중 오류가 발생했습니다. 처리된 기사와 서버 기록을 확인해 주세요.',
};
// 작성 서비스의 429 응답을 받으면 같은 실행에서 다른 후보의 요청을 이어가지 않습니다.
export function sharedNewsFailure(evidence: unknown): string | null {
  if (!evidence || typeof evidence !== 'object' || !('toolFailure' in evidence)) return null;
  const failure = evidence.toolFailure;
  if (!failure || typeof failure !== 'object' || !('kind' in failure)) return null;
  if ((failure.kind === 'rate_or_quota' || failure.kind === 'rate_limited')
    && 'httpStatus' in failure && failure.httpStatus === 429) return failure.kind;
  return typeof failure.kind === 'string'
    && ['credit_exhausted', 'insufficient_quota', 'authentication', 'permission'].includes(failure.kind)
    ? failure.kind : null;
}

// 오전 호출이 늦어져도 정기 회차 전까지 일반 후보를 소비하지 않습니다.
export function isExpiryRun(now = new Date()) {
  const local = new Date(now.getTime() + 9 * 3600000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  return minutes >= 8 * 60 && minutes < 11 * 60 + 10;
}

// 서버의 지역 설정과 무관하게 한국 시간의 고정 예약 시각을 계산합니다.
export function nextNewsRun(now = new Date()): string {
  const day = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  const slots = ['08:10', '11:10', '17:10'].map(time => new Date(`${day}T${time}:00+09:00`));
  const next = slots.find(slot => slot > now) ?? new Date(slots[0].getTime() + 86400000);
  return next.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
}
export function queueStatusLabel(value: unknown): string {
  if (!value || typeof value !== 'object' || !('reason' in value)
    || typeof value.reason !== 'string') return '현재 대기 이유를 확인하지 못했습니다.';
  return Object.hasOwn(LABELS, value.reason) ? LABELS[value.reason] : '현재 대기 이유를 확인하지 못했습니다.';
}

const attemptStates: Record<string, string> = {
  published: '공개', held: '보류', conflict: '처리 충돌', interrupted: '처리 중단',
};

function sourceNumber(value: unknown): value is string {
  return typeof value === 'string' && /^\d{9}$/.test(value);
}

function countLabel(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value + '건' : '미확인';
}

// 저장된 회차만 해석합니다. 종료 시각이나 현재 기사 상태로 과거 결과를 추정하지 않습니다.
export function newsRunSummary(result: unknown) {
  const run = (result && typeof result === 'object' ? result : {}) as Record<string, unknown>;
  const mode = run.mode === 'expiry' ? '만료 임박 재검수' : run.mode === 'regular' ? '정기 발행' : '회차 구분 미확인';
  const counts = [
    '시도 ' + countLabel(run.attempted), '공개 ' + countLabel(run.published),
    '보류 ' + countLabel(run.held), '처리 충돌 ' + countLabel(run.conflicts),
  ].join(' · ');
  // 분량 미달은 예약 전 제외되므로 검수 순서나 보류 횟수에 더하지 않습니다.
  const shorts = Array.isArray(run.shortSources) && run.shortSources.every(sourceNumber) ? run.shortSources : null;
  const excluded = '700자 미만 제외 ' + countLabel(shorts?.length) + (shorts?.length ? ' · 원문 ' + shorts.join(', ') : '');
  const stop = run.stopReason === 'no_candidates'
    ? '이번 회차에 더 검수할 후보가 없습니다.' : queueStatusLabel({ reason: run.stopReason });

  // 같은 번호가 여러 번 나와도 원래 순서를 보존하고 비공개 사유나 초안은 출력하지 않습니다.
  const attempts = Array.isArray(run.attempts) ? run.attempts.map((item: unknown) => {
    if (!item || typeof item !== 'object' || !('sourceId' in item) || !sourceNumber(item.sourceId))
      return '원문 번호와 상태 미확인';
    const status = 'status' in item ? item.status : null;
    const label = typeof status === 'string' && Object.hasOwn(attemptStates, status) ? attemptStates[status] : '상태 미확인';
    return item.sourceId + ' · ' + label;
  }) : [];
  const incomplete = typeof run.attempted === 'number'
    ? attempts.length !== run.attempted : attempts.length === 0;
  return { mode, counts, excluded, stop, attempts, incomplete };
}
