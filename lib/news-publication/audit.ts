import { NewsDraftError } from './errors';
import { newsToolFailure } from './tool-failure';

export const NEWS_REVIEW_VERSION = '2026-10-20-event-state-v2';
export type ReviewStage = 'generation' | 'draft' | 'sourceState' | 'caseClaims' | 'facts' | 'quality' | 'contentDepth';
export type ReviewEvent = { attempt: number; stage: ReviewStage; status: 'started' | 'passed' | 'held'; reason?: string };
type RepairRecord = {
  attempt: number;
  method: 'copy' | 'planned' | 'full';
  changes?: { answerChanged: boolean; changedParagraphs: number };
};

// 형식이 잘못된 응답은 변경 건수를 추정하지 않고 기존 초안 검사에 맡깁니다.
function comparableDraft(value: unknown): value is { answer: string; sections: { paragraphs: string[] }[] } {
  return !!value && typeof value === 'object' && !('skip' in value && value.skip === true)
    && 'answer' in value && typeof value.answer === 'string'
    && 'sections' in value && Array.isArray(value.sections) && value.sections.every(section =>
      Array.isArray(section?.paragraphs) && section.paragraphs.every((text: unknown) => typeof text === 'string'));
}

// 실제 도달한 단계만 기록합니다. 기록이 없는 단계를 통과로 추정하지 않습니다.
export class NewsReviewAudit {
  private attempt = 0;
  private stage: ReviewStage = 'generation';
  private events: ReviewEvent[] = [];
  private repairs: RepairRecord[] = [];
  private lastHoldReason?: string;
  nextAttempt(method?: RepairRecord['method']) {
    this.attempt++;
    this.start('generation');
    if (method) this.repairs.push({ attempt: this.attempt, method });
  }
  // 교정 요청만 남은 경우와 응답을 적용한 경우를 구분합니다. 원문과 초안은 저장하지 않습니다.
  recordChanges(before: unknown, after: unknown) {
    const repair = this.repairs.at(-1);
    if (repair?.attempt !== this.attempt || !comparableDraft(before) || !comparableDraft(after)) return;
    // 전체 재작성은 문단 순서도 달라질 수 있어 같은 위치의 결과 문단을 기준으로 셉니다.
    let changedParagraphs = 0;
    after.sections.forEach((section, i) => section.paragraphs.forEach((text, j) => {
      if (before.sections[i]?.paragraphs[j] !== text) changedParagraphs++;
    }));
    repair.changes = { answerChanged: before.answer !== after.answer, changedParagraphs };
  }
  start(stage: ReviewStage) { this.stage = stage; this.events.push({ attempt: this.attempt, stage, status: 'started' }); }
  pass(stage: ReviewStage) { this.events.push({ attempt: this.attempt, stage, status: 'passed' }); }
  hold(stage: ReviewStage, reason: string) {
    this.lastHoldReason = reason;
    this.events.push({ attempt: this.attempt, stage, status: 'held', reason: reason.slice(0, 240) });
  }
  sourceState(issue: string | null) {
    this.start('sourceState');
    if (issue) this.hold('sourceState', issue); else this.pass('sourceState');
    this.stage = 'draft';
  }
  snapshot(status: 'passed' | 'held') {
    return { version: NEWS_REVIEW_VERSION, checkedAt: new Date().toISOString(), status,
      events: [...this.events], repairs: this.repairs.map(repair => ({ ...repair })) };
  }
  fail(reason: string) {
    // 마지막 보류를 예외 처리에서 다시 기록할 때만 생략합니다. 잘라낸 문구로 비교하지 않습니다.
    const last = this.events.at(-1);
    if (last?.status !== 'held' || last.attempt !== this.attempt || last.stage !== this.stage || this.lastHoldReason !== reason)
      this.hold(this.stage, reason);
    return this.snapshot('held');
  }
}

export async function withNewsReviewAudit<T>(work: (audit: NewsReviewAudit) => Promise<T>) {
  const audit = new NewsReviewAudit();
  try {
    const result = await work(audit);
    return { ...result, reviewAudit: audit.snapshot('passed') };
  } catch (error) {
    // 작성 도구의 원시 오류에는 비밀값이 포함될 수 있으므로 저장하지 않습니다.
    const failure = newsToolFailure(error);
    const reason = error instanceof NewsDraftError ? error.message : failure.reason;
    const evidence = error instanceof NewsDraftError
      ? (error.evidence && typeof error.evidence === 'object' ? error.evidence : {})
      : { toolFailure: failure.detail };
    throw new NewsDraftError(reason, { ...evidence, reviewAudit: audit.fail(reason) });
  }
}
