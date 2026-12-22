import { DISTRICTS_BY_PROVINCE, PROVINCE_SHORT_TO_FULL } from "./regions";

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

export const questions = ["대상과 조건", "준비할 서류", "신청 절차", "기한과 주의점", "소득·재산", "지원액·지급 범위", "금리", "지급 시기", "기한 후 감액", "선정·심사 결과"] as const;
const resultKind = questions.indexOf("선정·심사 결과");
export function questionTopic(input: string) {
  const compact = input.replace(/\s/g, "");
  // 복수 사업의 동시 수급 가능성을 한쪽 사업의 조건만으로 설명하지 않습니다.
  const policies = programs.filter(([pattern]) => pattern.test(compact));
  // 다른 사업이 목록에 없어도 중복 수급 질문은 단일 사업의 마감 안내보다 먼저 처리합니다.
  // ‘둘 다’가 서류 두 종류나 같은 사업의 다음 달 지급을 가리킬 수도 있어 사업명도 확인합니다.
  const twoBenefits = policies.length > 1 || (policies.length === 1 && /주거급여|자녀장려금/.test(compact));
  const alsoClaim = twoBenefits && /둘다받|(?:받으면|받고|받으면서|수급중).+도(?:받|신청|수급)/.test(compact);
  const combined = alsoClaim || /중복(?:수급|수령|지원|가능|제한|으로받|해서받)|(?:동시(?:에)?|함께|같이)(?:받|수급|수령|지원)/.test(compact);
  if (policies.length > 1 && !combined && !/중복|동시/.test(compact)) return null;
  const match = policies.length > 1 || combined ? duplicate : topics.find(([pattern]) => pattern.test(compact));
  if (!match) return null;
  const documentWords = /서류|등본|초본|준비물|구비|증빙|통장사본|임대차계약서/;
  const documents = documentWords.test(compact);
  // 이미 제출하거나 확인한 내용 뒤에 이어지는 질문만 따로 봅니다.
  const followUp = compact.split(/(?:제출|결과확인|결과나온)한?(?:이후|후|하고|했는데)/).pop() ?? compact;
  if (!documentWords.test(followUp) &&
    (match[1] === "geunjang-earned-income-tax-credit-check" || match[1] === "youth-rent-checklist-2026")) {
    const asksPayment = /(?:지급|입금)(?:일|날짜|시기|기한|예정일|[은이]?언제)|(?:언제(?:쯤)?|얼마만에)(?:지급|입금|들어오|들어와)/;
    if (asksPayment.test(followUp)) return { slug: match[1], kind: 7 };
    // ‘결과가 언제 나와요’는 입금이나 신청 마감 안내로 대체하지 않습니다.
    if (/결과|발표|선정일|선정은?언제|언제선정/.test(followUp)) return { slug: match[1], kind: resultKind };
    if (!/(?:신청|접수|모집)[을를은는]?언제/.test(followUp)
      && /(?:언제(?:쯤)?|얼마만에)(?:받|나오|나와)/.test(followUp)) return { slug: match[1], kind: 7 };
  }
  // 신청할 수 있는 기간과 실제로 지원금을 받는 기간은 구분합니다.
  if (!documents && match[1] === "youth-rent-checklist-2026" && /지원기간|지급기간/.test(compact)
    && !/(신청|접수|모집)(기간|기한|일정)|마감/.test(compact)) return { slug: match[1], kind: 5 };
  if (!documents && match[1] === "geunjang-earned-income-tax-credit-check"
    && /기한후|(?:신청|접수)?(?:기간|기한)(?:이|을)?(?:지나|넘기|지난)/.test(compact)
    && /깎|감액|차감|감소|줄어|줄었|줄까|몇%|몇퍼센트/.test(compact)) return { slug: match[1], kind: 8 };
  const status = /(?:지금|현재|아직|오늘)(?:도|은|부터)?(?:신청|접수|모집)(?:가능|중|해도|할수|받|되나|될까|돼요|됩니까)/.test(compact)
    && !/대상|자격|조건|서류/.test(compact);
  const deadline = status || /기한|언제|마감|주의|(?:신청|접수|모집)(?:가능한?|할수있는)?(?:기간|시기|날짜(?!기준)|일(?!자?기준))/.test(compact);
  // 가구 소득 한도와 지급액을 구분하고 서류·신청 기간 질문을 우선합니다.
  if (match[1] === "geunjang-earned-income-tax-credit-check" && !documents && !deadline
    && !/소득|재산|자격|대상|조건|연봉/.test(compact)
    && /지급액|지원금액|최대금액|얼마/.test(compact)) return { slug: match[1], kind: 5 };
  if (!documents && !deadline) {
    if (match[1] === "youth-rent-checklist-2026") {
      if (/소득|재산|중위소득/.test(compact)) return { slug: match[1], kind: 4 };
      if (/지원액|지원금액|얼마|몇개월|몇달|월최대|지급액/.test(compact)) return { slug: match[1], kind: 5 };
    }
    if (match[1] === "small-business-policy-fund-mistakes" && /금리|이자율/.test(compact))
      return { slug: match[1], kind: 6 };
  }
  // 서류 이름과 대상자가 함께 나와도 명시적으로 물은 기한이나 방법을 먼저 확인합니다.
  const procedure = /(?:신청|제출)(?:하는)?(?:방법|절차)/.test(compact);
  const eligibility = /자격|대상|신청(?:일자?|날짜)기준(?:소득|재산|조건)|신청(?:가능한?|할수있는)?조건/.test(compact);
  const kind = deadline ? 3 : procedure ? 2 : documents ? 1 : eligibility ? 0
    : /신청|방법|절차/.test(compact) ? 2 : 0;
  // 두 사업을 함께 신청할 수 있는지는 접수 절차보다 중복 제한 조건부터 안내합니다.
  return { slug: match[1], kind: match === duplicate && kind === 2 ? 0 : kind };
}

export function allowedTopic(slug: string, kind: number) {
  // 결과 발표 일정은 검수된 자료가 없으므로 기존 미제공 안내를 사용합니다.
  if (kind === resultKind) return false;
  if (kind === 4) return slug === "youth-rent-checklist-2026";
  if (kind === 5) return slug === "youth-rent-checklist-2026" || slug === "geunjang-earned-income-tax-credit-check";
  if (kind === 7 || kind === 8) return slug === "geunjang-earned-income-tax-credit-check";
  if (kind === 6) return slug === "small-business-policy-fund-mistakes";
  return topics.some(([, value]) => slug === value) && Number.isInteger(kind) && kind >= 0 && kind < questions.length;
}

// 지역 사업이나 다른 모집 회차에 전국 사업의 마감 판단을 적용하지 않습니다.
export function outsideRentGuide(input: string) {
  const text = input.replace(/\s/g, "");
  if (/내년|작년|올해|지난해|(다음|추가|후속)(회차|모집|신청|접수|공고)|\d+회?차(?!례)|지자체|지역별/.test(text)) return true;
  if ([...text.matchAll(/\b(?:20\d{2}(?!\d|만|천|원)|\d{2}(?=년))/g)].some(([year]) => year !== "2026" && year !== "26")) return true;
  // 공백을 지우면 ‘계약서 구비’가 ‘서구’로 읽히므로 지명은 원문에서 확인합니다.
  // 시 이름은 독립된 단어일 때만 줄임말로 인정합니다. 수원지 등을 수원시로 읽지 않습니다.
  // 붙여 쓴 서류 준비 표현만 분리해 실제 서구·중구 지명은 보존합니다.
  const locationText = input.replace(/(계약서|신청서|증명서|확인서|서류\s*중)구비/g, "$1 구비");
  // ‘수원에서’처럼 조사가 붙어도 알아보되 ‘수원지’ 같은 일반 단어는 유지합니다.
  const separated = locationText.replace(/청년\s*월세/g, " ");
  const words = new Set(separated.split(/[^가-힣]+/).flatMap(word => [
    // ‘청주지원’, ‘수원거주자’처럼 지역 뒤에 붙는 정책 표현만 분리합니다.
    word.replace(/(?:지원|거주자).*$/, ""),
    word, word.replace(/(?:에서도|에서는|에서|에도|에는|에|은|는|도|의|으로|로)$/, ""),
  ]));
  return Object.entries(PROVINCE_SHORT_TO_FULL).some(([short, full]) => locationText.includes(short) || locationText.includes(full))
    || Object.values(DISTRICTS_BY_PROVINCE).some(names => names.some(name =>
      locationText.includes(name) || (name.endsWith("시") && words.has(name.slice(0, -1)))
    ));
}
