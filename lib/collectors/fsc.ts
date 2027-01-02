// 금융위원회 서민금융상품기본정보. 상품번호와 원자료는 표시 문구와 구분해 보존한다.
import type { Collector, CollectedItem } from "./index";
import { portalPage } from "./index";
import { inferRegionFromTitle } from "@/lib/regions";
import {
  extractAgeTags, extractBenefitTags, extractHouseholdTags,
  extractOccupationTags, extractRegionTags,
} from "@/lib/tags/taxonomy";

const API =
  "https://apis.data.go.kr/1160100/service/GetSmallLoanFinanceInstituteInfoService/getOrdinaryFinanceInfo";
const KEY = process.env.DATA_GO_KR_API_KEY || "";

type FscItem = {
  finPrdNm?: string; ofrInstNm?: string; hdlInst?: string;
  lnLmt?: string; irt?: string; irtCtg?: string;
  trgt?: string; tgtFltr?: string; suprTgtDtlCond?: string;
  usge?: string; rdptMthd?: string; maxTotLnTrm?: string;
  rltSite?: string; cnpl?: string; mgmDln?: string;
  snq?: string;
  prdExisYn?: string;
  rsdAreaPamtEqltIstm?: string;
  [key: string]: unknown;
};

type FscResponse = {
  response?: { body?: { items?: { item?: FscItem[] | FscItem }; totalCount?: number } };
};

// 유의미한 값 (dash 제외)
function original(v: string | undefined): string {
  const s = (v || "").trim();
  return s === "-" ? "" : s;
}

// 표시 문구만 복원한다. 번호와 주소, 원본 자료는 바꾸지 않는다.
function clean(v: string | undefined): string {
  return original(v).replaceAll("&#40;", "(").replaceAll("&#41;", ")");
}

// 두 기관에서 공통으로 제공하는 금리 설명을 사용한다. 원문에 없는 조건은 붙이지 않는다.
export function financeRate(rate: string, type: string) {
  if (!rate) return null;
  const detail = clean(type);
  const terms = detail.match(/^일반\s+(\d+(?:\.\d+)?)\s*\/\s*사회적배려대상자\s+(\d+(?:\.\d+)?)\s+완제자\(최소 (\d+)개월 이상 이용\)\s+재대출\s+(\d+(?:\.\d+)?)$/);
  if (terms && terms[4] === rate.replace(/%$/, "")) {
    return "일반 연 " + terms[1] + "% / 사회적배려대상자 연 " + terms[2] +
      "% / 최소 " + terms[3] + "개월 이상 이용 후 완제자 재대출 연 " + terms[4] + "%";
  }
  return clean(rate) + (detail ? " (" + detail + ")" : "");
}

// 두 기관의 한도 단위가 명시된 형식만 해석하고 다른 문장은 보존한다.
export function guaranteeLimit(text: string, id?: string) {
  if (id === "320" && text === "최대 10000") return "최대 10000만원";
  if (id && !/^(312|313|314|315|316)$/.test(id)) return text;
  const pair = text.match(/^(\d+) \* 같은 기업 당 보증금액 (\d+) 이내$/);
  if (pair) return "최대 " + pair[1] + "만원 · 같은 기업당 보증금액 " + pair[2] + "만원 이내";
  const tiers = text.match(/^Track1,2:본건 (\d+)이내\(같은기업당 최대 (\d+)이내\) Track3:본건 (\d+)이내\(같은기업당 (\d+)이내\)$/);
  if (tiers && tiers[2] === tiers[4]) return "1·2유형 최대 " + tiers[1] + "만원 · 3유형 최대 " + tiers[3] + "만원 · 같은 기업당 " + tiers[2] + "만원 이내";
  return text;
}
// 기관과 오류 문구가 모두 일치할 때만 안내를 교정하고 수집 원문은 보존한다.
export function financeContact(agency: string, contact: string) {
  // 충청북도 공고 제2026-1958호 4쪽의 공통 상담처만 표시하고 과거 상품 조건은 유지한다.
  if (agency === "충청북도기업진흥원" && /^충북기업진흥원\(043-230-9751~[6-9]\)$/.test(contact)) {
    return "충북기업진흥원 2027년 공통 문의 · 자금 상담 043-230-9751, 043-230-9729 / 온라인 시스템 문의 043-230-9752~9754, 043-230-9729";
  }
  // 확인한 원문 세 종류만 번호와 다음 기관명 사이를 나눈다.
  if (agency === "경기신용보증재단" && (
    contact === "경기신용보증재단 각 영업점 1577-5900경기도 지역금융과 031-8030-4723, 4724" ||
    contact === "경기신용보증재단 각 영업점 1577-5900경기도시장상권진흥원 1600-8001경기도 지역금융과 031-8030-4723, 4724"
  )) return contact.replace(/(\d)(?=경기도)/g, "$1 / ");
  if (agency === "대구신용보증재단" && contact === "죽전지점 : 053-560-6400유통단지지점 : 053-601-5255범어동지점 : 053-744-6500월배지점 : 053-639-4343동지점 : 053-982-7500중앙지점 : 053-256-0300서지점 : 053-571-2500") return contact.replace(/(\d)(?=[가-힣])/g, "$1 / ");
  if (agency === "광주신용보증재단" && contact === "광주신용보증재단 062-950-0000") return "광주신용보증재단 062-950-0011";
  if (agency === "신협" && /^신용협동중앙회 고객지원센터1566-60001644-600[0-3]$/.test(contact)) {
    return "신협 전자금융콜센터 1566-6000 / 1644-6000";
  }
  if (agency === "SGI서울보증" && contact === "033-370-2627") return "취급 저축은행 고객센터";
  if (agency === "경남신용보증재단" && contact === "055-715-5130") return "1644-2900";
  if (agency !== "지역신용보증재단" || !contact.startsWith("지역신용보증재단: ")) return contact;
  return contact
    .replace(/(?<=: |, )\(서울\) 1588-6119(?=, |$)/g, "(서울) 1577-6119")
    .replace(/(?<=: |, )\(경남\) 055-212-1250(?=, |$)/g, "(경남) 1644-2900")
    .replace(/(?<=: |, )\(제주\) 064-758-5740(?=, |$)/g, "(제주) 064-750-4800");
}

function productId(it: FscItem) {
  const agency = original(it.ofrInstNm) || original(it.hdlInst) || "금융위원회";
  return original(it.snq) || (agency + "-" + original(it.finPrdNm)).slice(0, 120);
}

// 전체 이력에는 전월 자료가 섞인다. 최신 월만 다시 읽고 완전성을 확인한 뒤 전달한다.
async function monthlyProducts() {
  async function read(month?: string) {
    const params = new URLSearchParams({serviceKey:KEY,pageNo:"1",numOfRows:month?"500":"1",resultType:"json"});
    if (month) params.set("basYm",month);
    const body = (await portalPage(API + "?" + params, 1)).json<FscResponse>()?.response?.body;
    const raw = body?.items?.item;
    return {items:Array.isArray(raw)?raw:raw?[raw]:[],total:Number(body?.totalCount)};
  }
  const month = (await read()).items[0]?.basYm;
  if (typeof month !== "string" || !/^\d{4}(0[1-9]|1[0-2])$/.test(month)) throw new Error("금융위 기준월 오류");
  const {items,total} = await read(month);
  if (!items.length || items.length !== total || items.some(it => it.basYm !== month || !clean(it.finPrdNm)))
    throw new Error("금융위 기준월 혼입 또는 상품 누락");
  const ids = items.map(productId);
  if (new Set(ids).size !== ids.length) throw new Error("금융위 상품번호 중복");
  return items;
}

const collector: Collector = {
  sourceCode: "fsc",
  label: "금융위 서민금융상품 (FSC)",
  enabled: () => !!KEY,
  async *fetch() {
    for (const it of await monthlyProducts()) {
      const title = clean(it.finPrdNm);
      if (!title) continue;
      // 현존하지 않는 상품 스킵
      if (it.prdExisYn === "N") continue;
      const provider = clean(it.ofrInstNm);
      const handler = clean(it.hdlInst);
      const agency = provider || handler || "금융위원회";
      // 같은 상품명 다른 기관 구분 — 제목에 기관 포함
      const fullTitle =
        provider && !title.includes(provider) ? `${title} (${provider})` : title;
      const sourceId = productId(it);
      const limit = guaranteeLimit(clean(it.lnLmt), sourceId);
      const rate = clean(it.irt);
      const rateType = clean(it.irtCtg);
      const target = clean(it.tgtFltr) || clean(it.trgt);
      const condition = clean(it.suprTgtDtlCond);
      const purpose = clean(it.usge);
      const repay = clean(it.rdptMthd);
      const maxTerm = clean(it.maxTotLnTrm);
      const site = original(it.rltSite);
      let contact = financeContact(agency, clean(it.cnpl));
      // 금융위 원문의 번호와 상담 주소가 일치할 때만 검수한 안내를 유지한다.
      if (provider === "신용회복위원회" && handler === provider) {
        const online = ", 사이버지부 상담(cyber.ccrs.or.kr)";
        if (contact === "신용회복위원회 대표번호 1375" + online) contact = "채무상담 대표번호 1375" + online;
        if (sourceId === "83" && title === "신용카드 사랑가득론" && contact === "상담센터 1600-5500" + online)
          contact = "채무상담 대표번호 1375 · 상품 원문 " + contact;
      }
      const deadline = clean(it.mgmDln);
      const area = clean(it.rsdAreaPamtEqltIstm);
      // 본문 빌드
      const parts: string[] = [];
      if (target) parts.push(`지원대상: ${target}`);
      if (condition) parts.push(`상세조건: ${condition}`);
      if (purpose) parts.push(`대출용도: ${purpose}`);
      if (limit) parts.push(`대출한도: ${limit}`);
      const interestRate = financeRate(rate, rateType);
      if (interestRate) parts.push("금리: " + interestRate);
      if (repay) parts.push(`상환방식: ${repay}`);
      if (maxTerm) parts.push(`최대 대출기간: ${maxTerm}`);
      if (handler) parts.push(`취급기관: ${handler}`);
      if (contact) parts.push(`문의: ${contact}`);
      if (deadline) parts.push(`모집기한: ${deadline}`);
      const description = parts.join("\n\n");
      const loanAmount = limit || null;
      // null 이면 UI 에서 "원문 링크가 수집되지 않았어요" 안내 + Google 검색 fallback.
      const applyUrl: string | null =
        site && /^https?:\/\//.test(site) ? site : null;
      const textBlob = [fullTitle, target, purpose, description].join(" ");
      const regionTags = extractRegionTags(textBlob);
      if (regionTags.length === 0) regionTags.push("전국");
      const occupationTags = extractOccupationTags(textBlob);
      const eligibility = target || null;
      const inquiry = contact ? "문의: " + contact : null;
      const applyMethod = handler && inquiry ? `${handler} (${inquiry})` : handler || inquiry;
      const item: CollectedItem = {
        sourceCode: "fsc", sourceId, table: "loan",
        title: fullTitle,
        category: "금융",
        target: target || "서민·취약계층",
        description: description.substring(0, 1500),
        eligibility,
        applyMethod,
        applyUrl,
        source: agency,
        sourceUrl: applyUrl,
        region: area || inferRegionFromTitle(title) || "전국",
        loanAmount,
        interestRate,
        repaymentPeriod: maxTerm || repay || null,
        regionTags,
        ageTags: extractAgeTags(textBlob),
        occupationTags,
        benefitTags: Array.from(new Set(["금융", ...extractBenefitTags(textBlob)])),
        householdTags: extractHouseholdTags(textBlob),
        rawPayload: it,
      };
      yield item;
    }
  },
};

export default collector;
