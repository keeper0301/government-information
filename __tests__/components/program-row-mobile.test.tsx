import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ProgramRow } from "@/components/program-row";
import type { DisplayProgram } from "@/lib/programs";

const sample: DisplayProgram = {
  id: "demo", type: "welfare", icon: "house", dday: 3,
  title: "[경기] 부천시 2027년 제28회 국제금형 및 관련산업전 참가기업 모집 공고",
  description: "지원 대상과 접수 방법을 공고에서 확인하세요.",
  category: "지원금", target: "기업", amount: "기업당 최대 1,000만 원 이내",
  source: "경기도 부천산업진흥원", sourceCode: null, sourceUrl: null,
  incomeTargetLevel: null, householdTargetTags: [], summaryShort: null, uniqueInsight: null,
};

function card(values: Partial<DisplayProgram> = {}, matched = false) {
  const program = { ...sample, ...values };
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(<ProgramRow program={program} matched={matched} />), "text/html",
  );
  return doc.querySelector("a")!;
}

it.each(["loan", "welfare"] as const)("모바일 %s 카드의 제목과 설명은 여러 줄을 사용한다", type => {
  const row = card({ type });
  expect(row.getAttribute("href")).toBe("/" + type + "/demo");
  expect(row.querySelector('[class~="max-md:line-clamp-3"]')?.textContent).toBe(sample.title);
  expect(row.querySelector('[class~="max-md:line-clamp-2"]')?.textContent).toBe(sample.description);
  expect(row.querySelector("svg")?.closest('[class~="max-md:hidden"]')).not.toBeNull();
});

it("맞춤 표시는 마감과 같은 줄에 두고 제목에서 분리한다", () => {
  const row = card({}, true);
  const badge = [...row.querySelectorAll("span")].find(el => el.textContent?.includes("내 조건"));
  expect(badge?.parentElement?.textContent).toContain("마감 3일 전");
  expect(badge?.parentElement?.textContent).not.toContain(sample.title);
  expect(row.getAttribute("aria-label")).toContain("내 조건");
  expect(card().textContent).not.toContain("내 조건");
});

it("금액과 기관명이 길어도 모바일에서 한 줄로 자르지 않는다", () => {
  const row = card();
  for (const value of [sample.amount, sample.source]) {
    const field = [...row.querySelectorAll("div,span")].find(el =>
      el.childElementCount === 0 && el.textContent === value && !el.closest('[class~="max-md:hidden"]'));
    expect(field).toBeDefined();
    expect(field?.classList.contains("truncate")).toBe(false);
    expect(field?.classList.contains("max-md:wrap-anywhere")).toBe(true);
  }
});

it("오늘 마감과 접수 예정, 마감됨을 구분하고 자체 설명을 우선한다", () => {
  expect(card({ dday: 0 }).textContent).toContain("오늘 마감");
  expect(card({ dday: null, awaitingQuarter: true }).textContent).toContain("접수 예정");
  const closed = card({ dday: 0, isClosed: true, uniqueInsight: "첫 설명\n다음 설명" });
  expect(closed.textContent).toContain("마감됨");
  expect(closed.textContent).not.toContain("오늘 마감");
  expect(closed.textContent).toContain("첫 설명");
  expect(closed.textContent).not.toContain("다음 설명");
});
