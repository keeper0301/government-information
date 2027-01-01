import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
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

it.each([
  ["welfare", false], ["loan", false], ["welfare", true], ["loan", true],
] as const)("%s 중복 카드 중 하나만 복원하고 강조한다 (저장 차단 %s)", (type, blocked) => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const program = { ...sample, type };
  const rows = <><ProgramRow program={program} /><ProgramRow program={program} /></>;
  const previous = location.href;
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  try {
    if (blocked) {
      const deny = () => { throw new DOMException("저장 차단", "SecurityError"); };
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(deny);
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(deny);
    }
    history.replaceState(null, "", "/" + type + "?page=2");
    flushSync(() => root.render(rows));
    const clicked = host.querySelectorAll("a")[1];
    clicked.addEventListener("click", event => event.preventDefault(), { once: true });
    clicked.click();
    flushSync(() => root.render(null));
    history.replaceState(null, "", "#program-demo");
    flushSync(() => root.render(rows));
    const cards = [...host.querySelectorAll("a")];
    for (const element of cards) {
      element.scrollIntoView = vi.fn();
      element.animate = vi.fn();
    }
    frames.forEach(callback => callback(0));
    // 저장을 차단하면 공고 순번을 알 수 없으므로 같은 공고의 첫 번째 카드를 선택한다.
    const selected = blocked ? 0 : 1;
    expect(cards[selected].scrollIntoView).toHaveBeenCalledTimes(1);
    expect(cards[selected].animate).toHaveBeenCalledTimes(1);
    expect(cards[1 - selected].scrollIntoView).not.toHaveBeenCalled();
    expect(cards[1 - selected].animate).not.toHaveBeenCalled();
    expect(cards[1].getAttribute("href")).toBe("/" + type + "/demo");
  } finally {
    root.unmount();
    host.remove();
    history.replaceState(null, "", previous);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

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

it.each(["welfare", "loan"] as const)("신청 기간이 없는 %s의 상시 접수를 단정하지 않는다", type => {
  const row = card({ type, dday: null, title: "상시 근로자 지원" });
  expect(row.textContent).toContain("신청 기간 미확인");
  expect(row.getAttribute("aria-label")).toContain("신청 기간 미확인");
  expect(card({ type, dday: null, title: "사업자 지원 (상시 모집)" }).getAttribute("aria-label"))
    .toContain(" · 상시 · ");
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
