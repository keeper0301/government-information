import type { NewsDraft } from './validation';

export const EDITORIAL_QUALITY_KEYS = ['scope', 'timeliness', 'usefulness', 'clarity', 'nonRepetition', 'coverage'] as const;
const labels = { scope: '대상 범위', timeliness: '시점', usefulness: '활용성', clarity: '명료성', nonRepetition: '반복 여부', coverage: '핵심 내용' };

// 근거가 없을 때에는 합격 여부를 지어내지 않고 미확인 사유만 받습니다.
export function qualitySchema(excerpts: string[], scopeStart: number, analysis: string[] | null, fixed: boolean) {
  return Object.fromEntries(EDITORIAL_QUALITY_KEYS.map(key => {
    const analysisOnly = key === 'usefulness' && analysis !== null;
    const indexes = excerpts.flatMap((text, index) => key === 'scope' || (index < scopeStart
      && (!analysisOnly || analysis.some(paragraph => paragraph.includes(text)))) ? [index] : []);
    const item = (numbers: number[], withDecision: boolean) => ({
      type: 'object', additionalProperties: false,
      required: withDecision ? ['passed', 'reason', 'excerptIndex'] : ['reason', 'excerptIndex'],
      properties: { ...(withDecision ? { passed: { type: 'boolean' } } : {}),
        reason: { type: 'string' }, excerptIndex: { type: 'integer', enum: numbers } },
    });
    // 고정 사례와 별도 해설은 전용 근거 번호 제한과 후속 검사를 그대로 사용합니다.
    if (fixed || analysisOnly) return [key, item([-1, ...indexes], true)];
    const missing = item([-1], false);
    return [key, indexes.length ? { anyOf: [item(indexes, true), missing] } : missing];
  }));
}

// 명시적인 실패 종결만 잡습니다. 단순한 '부족' 단어로 정책 사실이나 부정 설명을 막지 않습니다.
const rejectionReasons = [
  /(?:^|[.!?。\n])\s*(?:품질|검사|검토|평가)\s*(?:기준|요건)(?:을|를)?\s*(?:충족|만족)하지\s*못(?:합니다|한다|했습니다|했다)(?=[\s.!?。]|$)/u,
  /(?:^|[.!?。\n])\s*(?:이번\s*)?(?:품질\s*)?(?:판정|검사|검토)\s*(?:결과)?\s*[:：]?\s*(?:불합격|실패|보류)(?:입니다|이다)(?=[\s.!?。]|$)/u,
  /(?:^|[.!?。\n])\s*(?:(?:이|해당|이번)\s*)?(?:품질\s*)?(?:항목|검사|초안|본문|기사)(?:은|는|이|가)[^.!?。\n]{0,35}(?:통과할\s*수\s*없(?:습니다|다)|보류해야\s*(?:합니다|한다))(?=[\s.!?。]|$)/u,
];

// 합격 표시만 받아들이지 않고 항목별 이유와 실제 초안의 문장을 요구합니다.
export function validateEditorialQuality(value: unknown, draft: NewsDraft): boolean {
  return editorialQualityIssue(value, draft) === null;
}

export function editorialQualityIssue(value: unknown, draft: NewsDraft): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '품질 판정 누락';
  const checks = value as Record<string, { passed?: unknown; reason?: unknown; excerpt?: unknown }>;
  // 제목·질문·대상 이름만으로 시점·활용 정보·사례 보존을 입증할 수 없습니다.
  const explanation = [draft.answer, ...draft.sections.flatMap(section => section.paragraphs)];
  const failed = EDITORIAL_QUALITY_KEYS.find(key => checks[key]?.passed === false);
  if (failed) return labels[failed] + ' 품질 기준 미달';
  for (const key of EDITORIAL_QUALITY_KEYS) {
    const check = checks[key];
    const fields = (key === 'scope' ? [...explanation, draft.audience] : explanation)
      .map(text => text.replace(/\s+/g, ' '));
    const excerpt = typeof check?.excerpt === 'string' ? check.excerpt : '';
    if (excerpt.trim().length < 8 || excerpt.length > 160 || !fields.some(text => text.includes(excerpt.replace(/\s+/g, ' ').trim())))
      return labels[key] + ' 근거 누락 또는 불일치';
    if (check.passed !== true || typeof check.reason !== 'string' || check.reason.trim().length < 15
      || check.reason.length > 400 || rejectionReasons.some(pattern => pattern.test(check.reason as string)))
      return labels[key] + ' 판정 또는 사유 오류';
  }
  return null;
}
