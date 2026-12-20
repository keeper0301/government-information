import { expectedArea, reviewedArea } from "./local-welfare-jurisdiction";

// 목록에 들어온 주소를 그대로 호출하지 않고 복지로 지자체 상세 주소만 사용한다.
const endpoint = "https://www.bokjiro.go.kr/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do";
type Identity = { sourceId: string; title: string; region?: string | null; sourceUrl?: string | null };
export type Official = {
  wlfareInfoId: string; wlfareInfoNm: string; wlfareInfoReldBztpCd: string;
  addr?: string; bizChrDeptNm?: string; wlfareSprtBnftCn?: string;
  wlfareSprtTrgtCn?: string; wlfareSprtTrgtSlcrCn?: string;
  aplyMtdDc?: string; aplyMtdDcdnm?: string;
};

export function officialUrl(id: string) {
  return endpoint + "?wlfareInfoId=" + id + "&wlfareInfoReldBztpCd=02";
}

export function validLink(id: string, value?: string | null) {
  if (!value || !/^WLF\d{8}$/.test(id)) return false;
  try {
    const url = new URL(value);
    return url.origin + url.pathname === endpoint && !url.username && !url.password &&
      url.searchParams.getAll("wlfareInfoId").join() === id &&
      url.searchParams.getAll("wlfareInfoReldBztpCd").join() === "02";
  } catch { return false; }
}

const compact = (s?: string | null) => (s ?? "").replace(/\s+/g, "");

export function checkIdentity(item: Identity, official: Official) {
  if (official.wlfareInfoId !== item.sourceId || official.wlfareInfoReldBztpCd !== "02") return "번호 불일치";
  if (expectedArea(item)) return reviewedArea(item, official) ? null : "관할 근거 변경";
  const region = compact(item.region);
  const area = compact(official.addr);
  const dept = compact(official.bizChrDeptNm);
  const province = /^(서울특별시|부산광역시|대구광역시|인천광역시|광주광역시|대전광역시|울산광역시|세종특별자치시|경기도|강원특별자치도|충청[남북]도|전북특별자치도|전라남도|경상[남북]도|제주특별자치도)/;
  // 목록에 시·도만 있고 상세 주소는 ‘경기도 경기도교육청’처럼 표기되기도 한다.
  // 담당 부서의 첫 단어까지 같은 교육청일 때만 주소 차이를 허용한다.
  const office = region + "교육청";
  const sameOffice = region.match(province)?.[0] === region &&
    area === region + office && official.bizChrDeptNm?.trim().split(/\s+/)[0] === office;
  if (!region || !area || !(area === region || sameOffice || (region.endsWith(area) && dept.startsWith(region)))) {
    return "관할 불일치";
  }
  // 같은 이름의 구가 다른 시도에도 있으므로 담당 부서의 관할도 대조한다.
  if (province.test(dept) && !dept.startsWith(region)) return "담당 부서 관할 불일치";
  const title = compact(official.wlfareInfoNm);
  if (!title || ![title, title + "(" + region + ")"].includes(compact(item.title))) return "사업명 불일치";
  return null;
}

export async function readOfficial(item: Identity, get: typeof fetch = fetch): Promise<Official> {
  if (!validLink(item.sourceId, item.sourceUrl)) throw new Error("복지로 주소 불일치");
  const response = await get(officialUrl(item.sourceId), {
    signal: AbortSignal.timeout(5000), redirect: "error", cache: "no-store",
  });
  if (!response.ok) throw new Error("원문 조회 실패");
  const html = await response.text();
  // 복지로가 화면에 포함한 이중 인코딩 자료만 읽는다. 스크립트는 실행하지 않는다.
  const start = html.indexOf('{\\"wlfareInfoId\\":\\"' + item.sourceId + '\\"');
  const end = html.indexOf("}", start);
  if (start < 0 || end < 0) throw new Error("원문 없음");
  let data: Official;
  try {
    data = JSON.parse(JSON.parse('"' + html.slice(start, end + 1) + '"'));
  } catch { throw new Error("원문 형식 확인 필요"); }
  const reason = checkIdentity(item, data);
  if (reason) throw new Error(reason);
  if (!data.wlfareSprtBnftCn?.trim() && !data.wlfareSprtTrgtCn?.trim()) throw new Error("상세 본문 없음");
  return data;
}

// 독립된 예산 항목의 첫 금액만 제외합니다. 같은 줄에 이어지는 개인 지급액은 검사합니다.
function withoutBudget(text: string) {
  return text.replace(/(^|[\n\r,;❍○□•]|<br\s*\/?>)\s*(?:총\s*)?예\s*산\s*[:：]\s*[\d,]+(?:\.\d+)?\s*(?:억|만|천)?\s*원/gi, "$1");
}

function amounts(text: string) {
  return [...text.replace(/,/g, "").matchAll(/(\d+(?:\.\d+)?)\s*(만|천)?\s*원/g)]
    .map(([, value, unit]) => Number(value) * (unit === "만" ? 10000 : unit === "천" ? 1000 : 1));
}

function mealPrices(text: string) {
  const matches = text.matchAll(/(?:한\s*끼|1\s*식)(?:당)?\s*(?:지원\s*)?(?:단가(?:는|가)?)?\s*[:：]?\s*([\d,.]+\s*[만천]?\s*원)/g);
  return [...matches].flatMap(match => amounts(match[1]));
}

// 차이가 있으면 자동 교체하지 않는다. 연도별 금액과 예외 조건은 검토 대상으로 남긴다.
export function checkDetail(text: string, source: Official) {
  const method = compact([source.aplyMtdDc, source.aplyMtdDcdnm].join(" "));
  const noRequest = /별도신청(?:사항|절차)?없|신청불필요|신청없이/;
  const needsRequest = /방문|신청서제출|센터로신청|온라인신청/;
  if (noRequest.test(compact(text)) && needsRequest.test(method) && !noRequest.test(method))
    return "신청 절차 충돌";
  if (noRequest.test(method) && needsRequest.test(compact(text)) && !noRequest.test(compact(text)))
    return "신청 절차 충돌";
  const evidence = [source.wlfareSprtBnftCn, source.wlfareSprtTrgtCn,
    source.wlfareSprtTrgtSlcrCn, source.aplyMtdDc].join("\n");
  const prices = new Set(mealPrices(source.wlfareSprtBnftCn || ""));
  if (prices.size && mealPrices(text).some(price => !prices.has(price))) return "지원 금액 충돌(식사 단가)";
  const personal = withoutBudget(evidence);
  const known = new Set(amounts(personal));
  // 원문에 예산만 있는 경우 개인 지급액을 확인한 것으로 보지 않습니다.
  if ((known.size || personal !== evidence) && amounts(withoutBudget(text)).some(amount => !known.has(amount))) return "지원 금액 충돌";
  return null;
}
