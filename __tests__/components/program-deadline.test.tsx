import { act } from "react";
import { createRoot } from "react-dom/client";
import { currentDeadline, OpenRecommendation, SearchDeadline } from "@/components/policy/program-deadline";
import { programDeadline } from "@/lib/policy/application-deadline";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { getPopularPicks } from "@/lib/popular-picks";
import { HomeLocalRecommend } from "@/components/home-local-recommend";
import { getUrgentPrograms, loanToDisplay, welfareToDisplay } from "@/lib/programs";
import { ProgramRow } from "@/components/program-row";
import { AlertStrip } from "@/components/alert-strip";

// 종료된 후보와 같은 날 아직 열려 있는 후보를 함께 조회한다.
function from(table: string) {
  const later = { ...row, id: "later", title: "다음 정책", apply_method: null };
  return {
    count: table === "loan_programs" ? 2 : 0,
    data: table === "loan_programs" ? [row, later].map(item => ({
      ...item, region: "경상남도 밀양시", district: "밀양시", view_count: 10, created_at: "2026-12-12", benefit_tags: [],
    })) : [],
    select(fields: string) {
      if (fields !== "*" && fields !== "id") expect(fields).toContain("apply_method");
      return this;
    },
    order() { return this; }, limit() { return this; }, eq() { return this; },
    or() { return this; }, not() { return this; }, gt() { return this; },
    gte() { return this; }, lte() { return this; }, is() { return this; },
  };
}
vi.mock("@/lib/supabase/server", () => ({ createClient: () => ({ from }) }));
vi.mock("@/lib/supabase/admin", () => ({}));

const end = "2026-12-18";
const cutoff = Date.parse(end + "T18:00:00+09:00");
const row = {
  id: "demo", title: "밀양시 지원", apply_end: end, source: "밀양시",
  apply_method: "2026년 접수 마감은 12월 18일 오후 6시이며 예산 소진 시 조기 종료됩니다.",
};

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(cutoff); });
afterEach(() => { vi.useRealTimers(); });

it.each([loanToDisplay, welfareToDisplay])("종료 시각 이후 목록과 접근성 안내는 마감됨으로 표시한다", convert => {
  const program = convert(row as never);
  const html = renderToStaticMarkup(<ProgramRow program={program} />);
  expect(html.includes("마감됨")).toBe(true);
  expect(html).toMatch(/aria-label="[^"]*마감됨/);
  expect(html).not.toMatch(/D-0|상시/);
});

it("이미 끝난 사업은 홈 마감 임박에서 제외한다", () => {
  const program = loanToDisplay(row as never);
  expect(renderToStaticMarkup(<AlertStrip programs={[program]} />).length).toBe(0);
});

it("검색은 기한이 없으면 배지를 숨기고 대출 목록은 신청 기간 미확인으로 표시한다", () => {
  expect(renderToStaticMarkup(<SearchDeadline {...programDeadline(row)} />)).toContain("마감됨");
  expect(renderToStaticMarkup(<SearchDeadline {...programDeadline({apply_end: null})} />)).toBe("");
  expect(renderToStaticMarkup(<ProgramRow program={loanToDisplay({...row, apply_end: null} as never)} />))
    .toContain("신청 기간 미확인");
});

it.each(["문의 오후 6시", "접수 마감은 12월 17일 18:00", "접수 마감은 12월 18일 18:00에서 연장"])(
  "확실하지 않은 시각은 한국 자정까지 유지한다 %s", apply_method => {
    const data = { ...row, apply_method };
    vi.setSystemTime(Date.parse(end + "T23:59:59+09:00"));
    expect(programDeadline(data)).toMatchObject({ dday: 0, isClosed: false });
    vi.advanceTimersByTime(1000);
    expect(programDeadline(data)).toMatchObject({ dday: null, isClosed: true });
  });

it("열어 둔 목록과 검색은 정각에 마감되고 홈은 다음 후보만 유지한다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.setSystemTime(cutoff - 1000);
  const container = document.createElement("div");
  const root = createRoot(container);
  const first = loanToDisplay(row as never);
  const last = welfareToDisplay({ ...row, id: "later", title: "두 번째", apply_method: null } as never);
  try {
    await act(async () => root.render(<>
      <ProgramRow program={first} />
      <SearchDeadline {...first} />
      <aside><AlertStrip programs={[first, last]} /></aside>
      <ul><OpenRecommendation closesAt={first.closesAt}>지역 추천</OpenRecommendation></ul>
    </>));
    expect(container.textContent).toContain("오늘 마감");
    expect(container.querySelector("aside")?.textContent).toContain(first.title);
    expect(container.querySelector("ul")?.textContent).toContain("지역 추천");
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(container.textContent?.match(/마감됨/g)).toHaveLength(2);
    expect(container.querySelector("aside")?.textContent).not.toContain(first.title);
    expect(container.querySelector("aside")?.textContent).toContain(last.title);
    expect(container.querySelector("ul")?.textContent).toBe("");
    await act(async () => { vi.advanceTimersByTime(6 * 3600 * 1000); });
    expect(container.querySelector("aside")?.textContent).toBe("");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("자정에 끝나는 공고는 전날 화면 갱신 후에도 상세와 같은 남은 일수를 표시한다", () => {
  const now = Date.parse("2026-12-17T14:59:00Z");
  vi.setSystemTime(now);
  const status = programDeadline({ ...row, apply_method: "접수 마감 12월 18일 00:00" });
  expect(status.dday).toBe(1);
  expect(currentDeadline(status, now).dday).toBe(status.dday);
});

it("홈 마감 임박과 인기 목록은 종료 사업을 빼고 다음 후보를 유지한다", async () => {
  expect((await getUrgentPrograms()).map(p => p.id)).toEqual(["later"]);
  expect((await getPopularPicks()).map(p => p.id)).toEqual(["later"]);
});

it("홈 지역 추천은 마감된 행을 제외한다", async () => {
  const html = renderToStaticMarkup(await HomeLocalRecommend({
    signals: { district: "밀양시", region: "경남" } as never,
  }));
  expect(html).toContain("다음 정책");
  expect(html).toContain("1건");
  expect(html).not.toContain(row.title);
});
