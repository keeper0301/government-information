// ============================================================
// 서민금융진흥원 대출상품한눈에 (KINFA)
// ============================================================
// 엔드포인트: https://apis.data.go.kr/B553701/LoanProductSearchingInfo/
//            LoanProductSearchingInfo/getLoanProductSearchingInfo
// 응답: XML (기본)
//
// 핵심 필드 (소문자):
//   finprdnm   → 상품명
//   ofrinstnm  → 제공기관
//   hdlinst    → 취급기관
//   lnlmt      → 대출한도 (만원)
//   irt, irtCtg→ 금리, 금리구분
//   trgt, tgtFltr → 대상
//   suprtgtdtlcond → 상세조건
//   usge       → 대출용도
//   rdptmthd   → 상환방식
//   maxtotlntrm → 최대 대출기간 (년)
//   rltsite    → 관련 사이트 URL
//   cnpl       → 연락처
//   seq        → 일련번호 (sourceId)
//   rsdAreaPamtEqltIstm → 거주 지역
// ============================================================

import type { Collector, CollectedItem } from "./index";
import { portalPage } from "./index";
import { financeRate, guaranteeLimit } from "./fsc";
import { inferRegionFromTitle } from "@/lib/regions";
import {
  extractAgeTags,
  extractBenefitTags,
  extractHouseholdTags,
  extractOccupationTags,
  extractRegionTags,
} from "@/lib/tags/taxonomy";

const API =
  "https://apis.data.go.kr/B553701/LoanProductSearchingInfo/LoanProductSearchingInfo/getLoanProductSearchingInfo";
const KEY = process.env.DATA_GO_KR_API_KEY || "";

// XML 단일 태그 파싱 (loans-mss.ts 와 동일 패턴)
function parseXmlTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"));
  if (!m) return "";
  return m[1]
    .replace(/<!\[CDATA\[/g, "")
    .replace(/\]\]>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function clean(v: string): string {
  return v === "-" ? "" : v;
}

const collector: Collector = {
  sourceCode: "kinfa",
  label: "서민금융진흥원 대출상품 (KINFA)",
  enabled: () => !!KEY,

  async *fetch() {
    // 포털이 두 번째 쪽부터 요청 개수보다 많이 돌려주는 경우가 있어 한 번에 조회한다.
    let pageSize = 500;
    // 한 쪽이라도 실패하면 기존 상품이 일부만 갱신되지 않게 저장 전에 모두 확인한다.
    const pending = new Map<string, CollectedItem>();
    const MAX_PAGES = 10;
    // 포털의 30초 응답을 기다리되 예약 호출 90초 중 저장할 시간은 남긴다.
    const deadline = Date.now() + 75000;
    let total: number | undefined;

    for (let page = 1; page <= MAX_PAGES; page++) {
      const params = new URLSearchParams({
        serviceKey: KEY,
        pageNo: String(page),
        numOfRows: String(pageSize),
      });

      const xml = (await portalPage(`${API}?${params}`, page, undefined, deadline)).xml();
      const count = parseXmlTag(xml, "totalCount");
      if (!/^\d+$/.test(count) || Number(count) > 1000) throw new Error("서민금융 전체 건수 오류");
      total ??= Number(count);
      if (total !== Number(count)) throw new Error("서민금융 조회 중 건수 변경");

      const itemRegex = /<item>([\s\S]*?)<\/item>/g;
      let m: RegExpExecArray | null;
      let itemsOnPage = 0;

      while ((m = itemRegex.exec(xml)) !== null) {
        itemsOnPage++;
        const block = m[1];

        const title = parseXmlTag(block, "finprdnm").trim();
        const seq = parseXmlTag(block, "seq");
        if (!title || !/^\d+$/.test(seq) || pending.has(seq)) throw new Error("서민금융 상품 누락 또는 중복");
        const limitRaw = clean(parseXmlTag(block, "lnlmt"));
        const rate = clean(parseXmlTag(block, "irt"));
        const rateType = clean(parseXmlTag(block, "irtCtg"));
        const target = clean(parseXmlTag(block, "tgtFltr")) || clean(parseXmlTag(block, "trgt"));
        const condition = clean(parseXmlTag(block, "suprtgtdtlcond"));
        const purpose = clean(parseXmlTag(block, "usge"));
        const provider = clean(parseXmlTag(block, "ofrinstnm"));
        const handler = clean(parseXmlTag(block, "hdlinst"));
        const repay = clean(parseXmlTag(block, "rdptmthd"));
        const detailUrl = clean(parseXmlTag(block, "rltsite"));
        const contact = clean(parseXmlTag(block, "cnpl"));
        const maxTerm = clean(parseXmlTag(block, "maxtotlntrm"));
        const area = clean(parseXmlTag(block, "rsdAreaPamtEqltIstm"));

        const agency = provider || handler || "서민금융진흥원";

        // 본문 빌드
        const parts: string[] = [];
        if (target) parts.push(`지원대상: ${target}`);
        if (condition) parts.push(`상세조건: ${condition}`);
        if (purpose) parts.push(`대출용도: ${purpose}`);
        // 숫자만 제공한 경우에만 단위를 보충하고 문장이나 이미 있는 단위는 유지한다.
        const amount = limitRaw.replace(/^최대\s*/, "");
        const loanAmount = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(amount)
          ? "최대 " + amount + "만원" : guaranteeLimit(limitRaw) || null;
        const numericRate = /^\d+(?:\.\d+)?(?:\s*~\s*\d+(?:\.\d+)?)?$/.test(rate);
        const interestRate = financeRate(numericRate ? rate + "%" : rate, rateType);
        if (loanAmount) parts.push("대출한도: " + loanAmount);
        if (interestRate) parts.push("금리: " + interestRate);
        if (repay) parts.push(`상환방식: ${repay}`);
        if (maxTerm) parts.push(`최대 대출기간: ${maxTerm}년`);
        if (handler) parts.push(`취급기관: ${handler}`);
        if (contact) parts.push(`문의: ${contact}`);
        const description = parts.join("\n\n");

        // rltsite (관련 사이트 URL) 가 비어있을 때 KINFA portal 메인 URL 로
        // fallback 하면 모든 정책이 같은 portal 페이지로 가버려서 사용자가 정확한
        // 정책 페이지를 찾지 못함 (2026-04-26 사용자 보고: "이 글과 원문 링크가
        // 다르다"). source 는 "주택도시보증공사" 같은 정확한 운영 기관인데
        // URL 은 KINFA portal 이라 mismatch 발생.
        // 잘못된 URL 보다 null 이 안전 — UI 는 apply_url=null 일 때
        // "원문 링크가 수집되지 않았어요" 안내 + Google 검색 fallback 으로 처리.
        const applyUrl: string | null =
          detailUrl && /^https?:\/\//.test(detailUrl) ? detailUrl : null;

        const textBlob = [title, target, purpose, description].join(" ");
        const regionTags = extractRegionTags(textBlob);
        if (regionTags.length === 0) regionTags.push("전국");

        // eligibility / applyMethod — fsc collector 와 동일 이유. API 가 이미
        // target·handler·contact 를 내려주지만 기존엔 description 에만 들어가고
        // 구조화 컬럼은 300건 전부 NULL 이었음. 여기서 채워주면 카드가 완성됨.
        const eligibility = target || null;
        const applyMethod = handler
          ? contact
            ? `${handler} (문의: ${contact})`
            : handler
          : contact
          ? `문의: ${contact}`
          : null;

        pending.set(seq, {
          sourceCode: "kinfa",
          sourceId: seq,
          table: "loan",
          title,
          category: "금융",
          target: target || "서민·취약계층",
          description: description.substring(0, 1500),
          eligibility,
          applyMethod,
          applyUrl,
          source: agency,
          sourceUrl: applyUrl,
          // area 비어있을 때 title 에서 광역 추출 시도 → 실패 시 "전국" 유지.
          // 사고 (2026-05-07): "2025 속초시 출연 소상공인 협약보증" 가 area="" → "전국"
          // 으로 저장되어 사장님(전남) 화면 노출. inferRegionFromTitle 이 같은 사고 차단.
          region: area || inferRegionFromTitle(title) || "전국",
          loanAmount,
          interestRate,
          repaymentPeriod: maxTerm ? `${maxTerm}년` : repay || null,
          regionTags,
          ageTags: extractAgeTags(textBlob),
          occupationTags: extractOccupationTags(textBlob),
          benefitTags: Array.from(new Set(["금융", ...extractBenefitTags(textBlob)])),
          householdTags: extractHouseholdTags(textBlob),
          rawPayload: { seq, title, provider, handler, rate, limitRaw },
        });
      }

      // 제공처가 첫 쪽 분량을 제한하면 그 크기로 계속 읽고 마지막까지 건수를 대조한다.
      if (page === 1 && itemsOnPage > 0 && itemsOnPage < total && itemsOnPage < pageSize) pageSize = itemsOnPage;
      if (pending.size !== Math.min(total, page * pageSize) || itemsOnPage > pageSize)
        throw new Error("서민금융 상품 누락 또는 중복");
      if (pending.size === total) break;
    }
    if (pending.size !== total) throw new Error("서민금융 전체 건수 불일치");
    yield* pending.values();
  },
};

export default collector;
