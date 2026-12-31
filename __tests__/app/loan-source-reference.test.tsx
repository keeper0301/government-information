import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { LoanSourceReference } from "@/components/policy/loan-source-reference";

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
