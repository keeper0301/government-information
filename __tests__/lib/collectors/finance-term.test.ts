import { expect, it } from "vitest";
import type { CollectedItem } from "@/lib/collectors";
import { reviewedFields } from "@/lib/collectors/reviewed-fields";
import { sameFinanceSource } from "@/lib/collectors/notice-guard";

it("제공기관이 비어도 취급기관과 번호가 같은 수협은행 원자료만 동일로 분류한다", () => {
  const raw = {snq:"264", finPrdNm:"Sh소호대출", ofrInstNm:"-", hdlInst:"수협은행", prdExisYn:"Y"};
  const item: CollectedItem = {sourceCode:"fsc", sourceId:"264", source:"수협은행", table:"loan",
    title:raw.finPrdNm, rawPayload:raw};
  expect(sameFinanceSource(item, raw)).toBe(true);
  expect(sameFinanceSource({...item, source:"다른 은행"}, raw)).toBe(false);
  expect(sameFinanceSource({...item, sourceId:"265"}, raw)).toBe(false);
  expect(sameFinanceSource(item, {...raw, hdlInst:"다른 은행"})).toBe(false);
});

it("편집된 안내는 원자료가 그대로일 때만 변경 없음으로 구분하며 어느 쪽도 저장하지 않는다", async () => {
  const raw = { snq:"198", ofrInstNm:"신용회복위원회", finPrdNm:"은행동행론", prdExisYn:"Y",
    basYm:"202611", fileWrtDt:"20261130", irt:"2~4%", irtCtg:"고정금리", cnpl:"상담(기관)" };
  const saved = {source_id:"198", raw_payload:raw, description:"검수한 안내"};
  const db = {from(){return this;}, select(){return this;}, eq(){return this;}, async in(){return {data:[saved]};}};
  const item: CollectedItem = {sourceCode:"fsc", sourceId:"198", source:raw.ofrInstNm, title:raw.finPrdNm, table:"loan"};
  const next = {...raw, basYm:"202612", fileWrtDt:"20261231", cnpl:"상담&#40;기관&#41;"};
  for (const payload of [next, {...next, irtCtg:""}, {...next, rfrcCnpl:"042-380-3800"},
    {...next, irt:"2~5%"}, {...next, snq:"199"}, {...next, prdExisYn:"N"}, null]) {
    const guard = reviewedFields(db as never,"fsc",()=>({description:"목록 설명"}))!;
    expect(await guard.review([{...item,rawPayload:payload}])).toEqual([]);
    expect(guard.report()).toBe(payload === next ? "원자료 동일 1건" : "기존 자료 보호 보류 1건");
  }
});

// 기존 검수 안내는 저장하지 않고 건너뛰되 원자료 변화는 별도 보류한다.
it.each(["13", "55", "57", "58", "64", "66"])("검수 안내 유지와 조건 변경을 구분한다 %s", async id => {
  const source = id === "13" ? "강원신용보증재단" : "서민금융진흥원";
  const name = id === "13" ? "강원도형 사회적경제기업 특례보증" : "미소금융 운영자금";
  const title = name + " (" + source + ")";
  const raw = { snq: id, finPrdNm: name, ofrInstNm: source, lnLmt: "500", basYm: "202611",
    prdExisYn: "Y", maxTotLnTrm: id === "13" ? "1~5" : "5.5", cnpl: "상담(기관)" };
  const saved = {
    source_id: id, title: id === "13" ? "[과거 상품] " + title : title, raw_payload: raw,
    source_url: id === "13" ? "https://www.gwsinbo.or.kr/board/board_view.php?view_id=92&board_name=product_end&page=3"
      : id === "64" ? "https://www.fsc.go.kr/po010105/76542" : id === "58"
        ? "https://mmc.kinfa.or.kr/view/pdt/KFA_PDT_04010000" : "https://www.kinfa.or.kr/financialProduct/smileFinanceFunds.do",
    description: "검수한 안내", apply_method: id === "13" ? "강원신용보증재단 종료 공고입니다. 이 공고로 신규 신청할 수 없습니다." : "1397 상담",
    repayment_period: raw.maxTotLnTrm + "년", apply_url: null,
  };
  const db = { from() { return this; }, select() { return this; }, eq() { return this; },
    async in() { return { data: [saved] }; } };
  for (const change of [{}, { lnLmt: "501" }, { cnpl: "다른 번호" }, { extra: "신규 조건" }, { prdExisYn: "N" }]) {
    const rawPayload = { ...raw, basYm: "202612", cnpl: "상담&#40;기관&#41;", ...change };
    const item: CollectedItem = { sourceCode: "fsc", sourceId: id, table: "loan", source, title,
      repaymentPeriod: raw.maxTotLnTrm, rawPayload };
    const guard = reviewedFields(db as never, "fsc", () => ({ description: "목록 안내" }))!;
    expect(await guard.review([item])).toEqual([]);
    expect(guard.report()).toBe(Object.keys(change).length ? "기존 자료 보호 보류 1건" : "기존 안내 유지 1건");
  }
});

function setup(term = "1~5") {
  const saved = {
    source_id: "79", repayment_period: term + "년", interest_rate: "3.0~4.0%",
    description: "금리: 3.0~4.0%\n\n최대 대출기간: " + term + "년",
  };
  const item: CollectedItem = {
    sourceCode: "fsc", sourceId: "79", table: "loan", source: "신용회복위원회", title: "시험",
    repaymentPeriod: term, interestRate: "3~4%", rawPayload: { maxTotLnTrm: term },
    description: "금리: 3~4%\n\n최대 대출기간: " + term,
  };
  const db = {
    from() { return this; }, select() { return this; }, eq() { return this; },
    async in() { return { data: [saved] }; },
  };
  const reviewer = reviewedFields(db as never, "fsc", row => ({
    repayment_period: row.repaymentPeriod, description: row.description, interest_rate: row.interestRate,
  }))!;
  return { saved, item, reviewer };
}

it.each(["1~5", "2.5", "5~30", "10~50"])("기존 연 단위를 복원하고 원자료는 유지한다 %s", async term => {
  const { saved, item, reviewer } = setup(term);
  expect(await reviewer.review([item])).toHaveLength(1);
  expect(item).toMatchObject({ description: saved.description, repaymentPeriod: saved.repayment_period,
    interestRate: saved.interest_rate, rawPayload: { maxTotLnTrm: term } });
  saved.repayment_period = "6개월";
  expect(await reviewer.canRetry(item)).toBe(false);
});

it.each(["1~6", "1~5개월", "1~5년 이내", ""])("기간이나 단위 변경은 보류한다 %s", async term => {
  const { item, reviewer } = setup();
  item.rawPayload = { maxTotLnTrm: term };
  item.repaymentPeriod = term;
  item.description = "금리: 3~4%\n\n최대 대출기간: " + term;
  expect(await reviewer.review([item])).toEqual([]);
});

it("다른 본문 변경이나 원문 기간 누락은 그대로 보류한다", async () => {
  for (const change of [{ description: "추가 조건\n" }, { rawPayload: {} }]) {
    const { item, reviewer } = setup();
    if (change.description) item.description = change.description + item.description;
    else item.rawPayload = change.rawPayload;
    expect(await reviewer.review([item])).toEqual([]);
    expect(item.repaymentPeriod).toBe("1~5");
  }
});
