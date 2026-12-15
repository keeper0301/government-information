// 기기에서 질문을 분류합니다. 입력 문장이나 저장된 개인 조건은 전송하지 않습니다.
const programs = [
  [/근로장려금/, "geunjang-earned-income-tax-credit-check"],
  [/청년.*월세|월세.*청년/, "youth-rent-checklist-2026"],
  [/소상공인.*자금|정책자금/, "small-business-policy-fund-mistakes"],
] as const;
const duplicate = [/중복|동시.*지원/, "policy-duplicate-benefit-limits"] as const;
const topics = [
  ...programs,
  duplicate,
  [/복지로|보조금24/, "bokjiro-vs-gov24-difference"],
  [/전화.*문의|문의.*전화/, "policy-application-call-script"],
  [/마감|접수기한/, "deadline-policy-not-missing"],
  [/서류|등본|초본/, "documents-before-government-benefit"],
] as const;

export const questions = ["대상과 조건", "준비할 서류", "신청 절차", "기한과 주의점"] as const;
export function questionTopic(input: string) {
  const compact = input.replace(/\s/g, "");
  // 복수 사업의 동시 수급 가능성을 한쪽 사업의 조건만으로 설명하지 않습니다.
  const policies = programs.filter(([pattern]) => pattern.test(compact));
  if (policies.length > 1 && !/중복|동시/.test(compact)) return null;
  const match = policies.length > 1 ? duplicate : topics.find(([pattern]) => pattern.test(compact));
  if (!match) return null;
  const kind = /서류|등본|초본|준비물/.test(compact) ? 1 : /기한|언제|마감|주의/.test(compact) ? 3
    : /신청|방법|절차/.test(compact) ? 2 : 0;
  return { slug: match[1], kind };
}

export function allowedTopic(slug: string, kind: number) {
  return topics.some(([, value]) => slug === value) && Number.isInteger(kind) && kind >= 0 && kind < questions.length;
}
