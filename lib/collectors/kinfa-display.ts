import { financeRate, guaranteeLimit } from "./fsc";

// 포털이 괄호를 문자 번호로 반환하는 경우가 있다. 원자료는 바꾸지 않는다.
function parentheses(value: string) {
  return value.replaceAll("&#40;", "(").replaceAll("&#41;", ")");
}

export function kinfaTerm(raw: string) {
  const term = parentheses(raw);
  if (!term) return null;
  // 최대 대출기간은 숫자만 오면 연 단위다. 개월이나 설명 문구에는 덧붙이지 않는다.
  if (/^~?\s*\d+(?:\.\d+)?(?:\s*[,~]\s*\d+(?:\.\d+)?)*$/.test(term)) return term + "년";
  // 괄호가 단위 자체일 수 있어 연 단위 설명 또는 같은 개월 수가 확인돼야 한다.
  const note = term.match(/^(\d+)\s*(\([^()]*\d+년[^()]*\))$/);
  if (note) return note[1] + "년" + note[2];
  const months = term.match(/^(\d+)\s*(\(최대 (\d+)개월, 보증기간 이내\))$/);
  if (months && Number(months[1]) * 12 === Number(months[3])) return months[1] + "년" + months[2];
  const pair = term.match(/^\(운전\)\s*(\d+)\s*\(시설\)\s*(\d+)$/);
  if (pair) return "운전 " + pair[1] + "년 · 시설 " + pair[2] + "년";
  return term.replace(/^(시설 \d+년)(운전 \d+년)$/, "$1 · $2");
}

export function kinfaAmount(raw: string) {
  const limit = parentheses(raw);
  const amount = limit.replace(/^최대\s*/, "");
  if (/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(amount)) return "최대 " + amount + "만원";
  if (/^(?:\d+|\d{1,3}(?:,\d{3})+)\s*~\s*(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(amount)
    || /^학기당 \d+$/.test(limit)) return limit + "만원";
  // 두 자금의 한도가 모두 식별되는 형식만 변환한다. 붙어 있는 숫자는 나누지 않는다.
  const pair = limit.match(/^(운영자금 최대 \d+, 창업자금 \d+|학자금 \d+, 그 외 \d+)$/);
  if (pair) return limit.replace(/\d+/g, "$&만원");
  const funds = limit.match(/^\(시설\)\s*(\d{1,3}(?:,\d{3})*)\s*\(운전\)\s*(\d{1,3}(?:,\d{3})*)$/);
  if (funds) return "시설 " + funds[1] + "만원 · 운전 " + funds[2] + "만원";
  return guaranteeLimit(limit) || null;
}

function rateText(rate: string) {
  if (/^(?:~\s*)?\d+(?:\.\d+)?$/.test(rate) ||
      /^\d+(?:\.\d+)?\s*~\s*\d+(?:\.\d+)?$/.test(rate) ||
      /^(?:은행금리\s*-|기준금리\s*\+|~CD3개월물\s*\+|협약금리-이차보전율)\s*\d+(?:\.\d+)?$/.test(rate)) {
    return rate + "%";
  }
  if (/^\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)+$/.test(rate)) {
    return rate.replace(/\d+(?:\.\d+)?/g, "$&%");
  }
  // 대상별 금리와 기간을 혼동하지 않도록 문장 전체가 일치할 때만 바꾼다.
  return rate
    .replace(/^학자금\s*(\d+(?:\.\d+)?),\s*그 외 (\d+(?:\.\d+)?)$/, "학자금 $1%, 그 외 $2%")
    .replace(/^(\d+(?:\.\d+)?)\(중저신용\)\s*,\s*(\d+(?:\.\d+)?)\(고신용\)$/, "중저신용 $1% · 고신용 $2%")
    .replace(/^은행별 상이\((\d+(?:\.\d+)?)이하\)$/, "은행별 상이($1% 이하)")
    .replace(/^은행별 상이\((\d+~\d+)\)$/, "은행별 상이($1%)")
    .replace(/^(\d+년간 \d+~\d+)$/, "$1%");
}

export function kinfaRate(raw: string, type: string) {
  return financeRate(rateText(parentheses(raw)), type);
}
