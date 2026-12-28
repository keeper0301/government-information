// 원문이 조건을 명시한 경우에만 적용합니다. 다른 사업의 자격 요건은 추정하지 않습니다.
function sentences(text: string) {
  return text.split(/[.!?。\n]/u).map(part => part.replace(/[\s·ㆍ,]/gu, '')).filter(Boolean);
}

const overdue = /(?:연체.{0,8}(?<!\d)3개월|(?<!\d)3개월.{0,8}연체)/u;
const phoneDebt = /통신(?:비|요금|채무|료)/u;
const combined = /통합(?:채무)?조정|통합해조정|(?:한번에|함께|묶어|동시에|일괄|한꺼번에)(?:신청|조정)/u;
const alone = /통신(?:비|요금|채무|료)(?:만|단독)/u;
const denied = /(?:신청|조정).{0,12}(?:할수없|불가능|할수는없|되지않|안됩|불가|어렵|제외)/u;

// 조정 가능성을 설명한 원문에만 적용하고 상담을 언급하지 않은 문장도 검사합니다.
function assertsEligibility(sentence: string) {
  if (!sentence.includes('학자금') || !overdue.test(sentence)) return false;
  const definite = /채무조정대상(?:자)?(?:이|가|에|으로)?(?:확정)?(?:된다(?:며|고밝|$)|됩니다(?:만|$)|되며|되고|돼요$|이다$|입니다$|해당합니다$|해당한다$|확정$)/u;
  return definite.test(sentence);
}

function confusesStudentCounseling(sentence: string) {
  if (!sentence.includes('학자금') || !overdue.test(sentence) || !sentence.includes('상담')) return false;
  // 연체 기간이 조정 절차에 붙어 있거나, 상담 전제라는 주장을 직접 부정하면 보존합니다.
  if (/연체.{0,10}(?:되기전|않아도|필요없|필요가없)/u.test(sentence)) return false;
  if (/상담.{0,30}(?:조건|요건|전제|것|다는뜻|다는의미)(?:이|은|는|가)?아(?:닙니다|니다)$/u.test(sentence)) return false;
  if (/채무조정대상(?:자)?만.{0,12}상담/u.test(sentence)) return true;
  if (/3개월.{0,12}연체.{0,6}채무조정(?:대상|을?신청)/u.test(sentence)
    && !/상담.{0,8}(?:받으려면|조건|요건)/u.test(sentence)) return false;
  return true;
}

function includesRestriction(part: string) {
  if (alone.test(part) && denied.test(part)) return true;
  if (!/금융(?:기관)?(?:의)?(?:채무|대출|빚)/u.test(part)) return false;
  // '연체되지 않은 경우에만'처럼 조건을 뒤집은 표현은 근거가 아닙니다.
  return /연체(?:한|된|하는|중인)?(?:경우에만|경우에한해|사람만|때만|경우만)|연체(?:해야|돼야|되어야|가있어야)/u.test(part);
}

function telecomIssue(parts: string[]) {
  for (const [index, sentence] of parts.entries()) {
    if (!phoneDebt.test(sentence) || /(?:조정|신청)(?:안내|소개|절차|방법)$/u.test(sentence)) continue;
    if (alone.test(sentence)) {
      if (!/신청|조정/u.test(sentence) || denied.test(sentence)) continue;
      if (/상담(?:을)?신청/u.test(sentence) && !sentence.includes('조정')) continue;
    } else {
      if (!combined.test(sentence)) continue;
      // 직전 또는 다음 문장에 있는 제한도 인정하되 단독 허용 주장은 따로 차단합니다.
      if (parts.slice(Math.max(0, index - 1), index + 2).some(includesRestriction)) continue;
    }
    return '통신비만 연체하면 통합 조정을 신청할 수 없다는 제한과 금융 채무 동시 연체 조건을 정확히 설명하세요.';
  }
  return null;
}

export function debtConditionIssue(texts: string[], body: string): string | null {
  const source = sentences(body);
  const adjustment = source.filter(part => /학자금대출.{0,12}(?<!\d)3개월이상연체.{0,12}채무조정대상/u.test(part));
  const conditional = adjustment.some(part => /채무조정대상(?:자)?(?:이|가)?될수있/u.test(part));
  const student = adjustment.length > 0 && source.some(part => /학자금.{0,80}상담/u.test(part));
  const telecom = source.some(part => /통신(?:비|요금|채무)만.{0,15}연체.{0,15}신청할수없/u.test(part))
    && source.some(part => /금융(?:기관)?채무와함께연체.{0,12}한해통합조정/u.test(part));
  if (!conditional && !student && !telecom) return null;
  for (const text of texts) {
    const parts = sentences(text);
    if (conditional && parts.some(assertsEligibility))
      return '학자금 대출을 3개월 이상 연체하면 채무조정 대상이 될 수 있다고 설명하세요. 자격이 확정된 것으로 단정하지 마세요.';
    if (student && parts.some(confusesStudentCounseling))
      return '학자금 대출의 3개월 이상 연체는 채무조정 대상과 관련된 조건입니다. 무료 상담의 필수 조건처럼 쓰지 마세요.';
    const issue = telecom && telecomIssue(parts);
    if (issue) return issue;
  }
  return null;
}
