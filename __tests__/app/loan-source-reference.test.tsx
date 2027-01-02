import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { LoanSourceReference } from "@/components/policy/loan-source-reference";

it.each([
  ["fsc","53","사업수행기관 창업·운영자금_창업자금"],
  ["fsc","55","사업수행기관 창업·운영자금_운영자금"],
  ["fsc","57","운영자금"], ["fsc","58","사업수행기관 창업·운영자금_시설개선자금"],
  ["fsc","66","운영자금_무등록사업자"], ["kinfa","332","운영자금_청년"], ["kinfa","333","운영자금_프리랜서"],
])("미소금융 %s %s에만 원문과 전화 상담을 함께 제공한다", (sourceCode,sourceId,name) => {
  const agency = "서민금융진흥원";
  const title = "미소금융 " + name + (sourceCode === "fsc" ? " (" + agency + ")" : "");
  const props = {sourceCode, sourceId, title, agency};
  const html = renderToStaticMarkup(<LoanSourceReference {...props} />);
  expect(html).toContain('href="tel:1397"');
  expect(html).toContain(["53","58"].includes(sourceId) ? "KFA_PDT_04010000" : "smileFinanceFunds.do");
  expect(html).not.toContain("신청하기");
  for (const change of [{agency:"다른 기관"}, {title:"[과거 상품] " + title}, {sourceCode:"mss"}, {sourceId:"0"}])
    expect(renderToStaticMarkup(<LoanSourceReference {...props} {...change} />)).toBe("");
});

it.each([
  ["79", "희망사다리론"],
  ["80", "희망사다리론_학자금"],
  ["81", "사회복지론"],
  ["82", "새출발 마중물론"],
  ["83", "신용카드 사랑가득론"],
  ["84", "새희망 힐링론"],
  ["85", "개인회생론"],
  ["86", "제주특별자치도 혼디론"],
  ["87", "강원도 재기성공자금"],
  ["88", "대구광역시 울타리론"],
  ["89", "경기도 재도전론"],
  ["90", "대전광역시 드림론"],
  ["91", "부산광역시 부비론"],
  ["92", "경상북도 낙동강론"],
  ["93", "LH공사 행복론"],
  ["94", "광주광역시 빛고을론"],
  ["95", "인천광역시 어진론"],
  ["96", "서울특별시 한강론"],
  ["97", "충청남도 더행복충남론"],
  ["98", "전라북도 더불어행복론"],
  ["176", "경상남도 경남희망론"],
  ["198", "은행동행론"],
])("신용회복위원회 상품 %s에 채무상담만 안내한다", (sourceId, name) => {
  const agency = "신용회복위원회";
  const props = { sourceCode: "fsc", sourceId, title: name + " (신용회복위원회)", agency };
  const html = renderToStaticMarkup(<LoanSourceReference {...props} />);
  expect(html).toContain('href="tel:1375"');
  expect(html).toContain('href="https://www.fsc.go.kr/po010101/87323"');
  expect(html).not.toContain("신청하기");
  for (const change of [{ agency: null }, { title: "[과거 상품] " + props.title }, { sourceCode: "kinfa" }, { sourceId: sourceId === "79" ? "80" : "79" }])
    expect(renderToStaticMarkup(<LoanSourceReference {...props} {...change} />)).toBe("");
});

it("대전 햇살론에 재단 대표번호와 지점별 문의처를 구분한다", () => {
  const props = { sourceCode: "fsc", sourceId: "300", title: "보증부 서민대출(햇살론) 협약보증 (대전신용보증재단)", agency: "대전신용보증재단" };
  const html = renderToStaticMarkup(<LoanSourceReference {...props} />);
  for (const [label, end] of [["재단 대표",0], ["중구",2], ["서구",6], ["유성",7], ["동구",5], ["대덕",4]])
    expect(html).toContain('href="tel:042-380-380' + end + '">' + label);
  expect(html).toContain("https://www.sinbo.or.kr/sub02_04_02_01/view/page/2/id/102");
  expect(html).not.toContain("3926");
  for (const change of [{ agency: null }, { title: "다른 햇살론" }, { sourceCode: "kinfa" }, { sourceId: "301" }])
    expect(renderToStaticMarkup(<LoanSourceReference {...props} {...change} />)).toBe("");
});

const cases = [
  ["62", "미소금융 취약계층자립자금", "서민금융진흥원", "152334364426025.pdf#page=29", "과거"],
  ["183", "전북 기술창업 활성화 특례보증", "전북신용보증재단", "PBLN_000000000101229", "조기 종료"],
  ["192", "충청남도 소상공인자금", "충남신용보증재단", "PBLN_000000000117094", "한도"],
  ["279", "민간사업수행기관 생활안정자금_재단법인 밴드", "서민금융진흥원", "privateBusinessFunds.do", "생활안정자금"],
];

it.each(cases)("상품 %s는 참고자료로만 표시하고 기관과 제목을 검사한다", (sourceId, name, agency, path, note) => {
  const props = {sourceCode:"fsc", sourceId, title: name + " (" + agency + ")", agency};
  const html = renderToStaticMarkup(<LoanSourceReference {...props} />);
  expect(html).toContain(path);
  expect(html).toContain(note);
  if (sourceId === "279") expect(html).toContain("1397");
  expect(html).not.toContain("신청하기");
  for (const change of [{agency:"다른 기관"}, {title:name+" 추가"}, {sourceCode:"mss"}, {sourceId:"0"}]) {
    expect(renderToStaticMarkup(<LoanSourceReference {...props} {...change} />)).toBe("");
  }
});
