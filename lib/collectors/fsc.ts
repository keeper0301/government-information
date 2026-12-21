// 금융위원회 서민금융상품기본정보. 상품번호와 원자료는 표시 문구와 구분해 보존한다.
import type { Collector, CollectedItem } from "./index";
import { portalPage } from "./index";
import { inferRegionFromTitle } from "@/lib/regions";
import {
  extractAgeTags,
  extractBenefitTags,
  extractHouseholdTags,
  extractOccupationTags,
  extractRegionTags,
} from "@/lib/tags/taxonomy";

const API =
  "https://apis.data.go.kr/1160100/service/GetSmallLoanFinanceInstituteInfoService/getOrdinaryFinanceInfo";
const KEY = process.env.DATA_GO_KR_API_KEY || "";

type FscItem = {
  finPrdNm?: string;
  ofrInstNm?: string;
  hdlInst?: string;
  lnLmt?: string;
  irt?: string;
  irtCtg?: string;
  trgt?: string;
  tgtFltr?: string;
  suprTgtDtlCond?: string;
  usge?: string;
  rdptMthd?: string;
  maxTotLnTrm?: string;
  rltSite?: string;
  cnpl?: string;
  mgmDln?: string;
  snq?: string;
  prdExisYn?: string;
  rsdAreaPamtEqltIstm?: string;
  [key: string]: unknown;
};

type FscResponse = {
  response?: {
    body?: {
      items?: { item?: FscItem[] | FscItem };
      totalCount?: number;
    };
  };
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

const collector: Collector = {
  sourceCode: "fsc",
  label: "금융위 서민금융상품 (FSC)",
  enabled: () => !!KEY,

  async *fetch() {
    const PER_PAGE = 100;
    // MAX_PAGES 3 = 최대 300건. lastFetchedAt 증분 수집 미구현 + Vercel 60초
    // 한도 방지. 금융상품은 매일 대량 신규 등록 안 됨, 상위 3페이지면 최신분 커버.
    const MAX_PAGES = 3;

    for (let page = 1; page <= MAX_PAGES; page++) {
      const params = new URLSearchParams({
        serviceKey: KEY,
        pageNo: String(page),
        numOfRows: String(PER_PAGE),
        resultType: "json",
      });

      const data = (await portalPage(`${API}?${params}`, page)).json<FscResponse>();

      const raw = data?.response?.body?.items?.item;
      const items: FscItem[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
      if (items.length === 0) break;

      for (const it of items) {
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

        const seq = original(it.snq);
        const originalAgency = original(it.ofrInstNm) || original(it.hdlInst) || "금융위원회";
        const sourceId = seq || `${originalAgency}-${original(it.finPrdNm)}`.slice(0, 120);

        const limit = clean(it.lnLmt);
        const rate = clean(it.irt);
        const rateType = clean(it.irtCtg);
        const target = clean(it.tgtFltr) || clean(it.trgt);
        const condition = clean(it.suprTgtDtlCond);
        const purpose = clean(it.usge);
        const repay = clean(it.rdptMthd);
        const maxTerm = clean(it.maxTotLnTrm);
        const site = original(it.rltSite);
        const contact = clean(it.cnpl);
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
        const applyMethod = handler
          ? contact
            ? `${handler} (문의: ${contact})`
            : handler
          : contact
          ? `문의: ${contact}`
          : null;

        const item: CollectedItem = {
          sourceCode: "fsc",
          sourceId,
          table: "loan",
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

      if (items.length < PER_PAGE) break;
    }
  },
};

export default collector;
