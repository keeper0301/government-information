import { afterEach, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProgramRow } from "@/components/program-row";
import { GET } from "@/app/api/app-policy-updates/change/route";
import { welfareToDisplay } from "@/lib/programs";
import type { WelfareProgram } from "@/lib/database.types";

const read = vi.fn();
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => ({
    from: () => ({
      select() { return this; }, eq() { return this; }, not() { return this; }, maybeSingle: read,
    }),
  }),
}));

const mainId = "f8a186dc-6972-4dd8-bfe6-b6d3f2567acb";
const oldId = "665d9d95-83fa-4605-9ce5-5a039073f857";
const main = {
  source_code: "press_l2_confirm", source_id: "e460ed21-ec3d-423d-bbdf-5b0335542e24",
  source_url: "https://www.pocheon.go.kr/www/selectBbsNttView.do?bbsNo=5014&nttNo=807649&key=3731&pageUnit=10&pageIndex=1",
  apply_start: "2027-03-01", apply_end: "2027-03-31", duplicate_of_id: null,
};
const old = {
  source_code: "local-welfare", source_id: "WLF00006804", duplicate_of_id: mainId,
  source_url: "https://www.bokjiro.go.kr/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do?wlfareInfoId=WLF00006804&wlfareInfoReldBztpCd=02",
};
const march = { start: "2027-03-01", end: "2027-03-31" };
const june = { start: "2027-06-01", end: "2027-06-30" };
const september = { start: "2027-09-01", end: "2027-09-30" };
const november = { start: "2027-11-01", end: "2027-11-30" };

it("목록 배지와 화면 읽기 안내 모두 분기 대기, 기간 미확인, 상시 신청을 구분한다", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-04-01T00:00:00Z"));
  const row = { ...main, id: mainId, title: "포천 쌀", source: "포천시" } as unknown as WelfareProgram;
  const render = (input: WelfareProgram) =>
    renderToStaticMarkup(createElement(ProgramRow, { program: welfareToDisplay(input) }));
  const waiting = render(row);
  expect(waiting).not.toContain("상시");
  expect(waiting).toContain(">접수 예정</span>");
  expect(waiting).toContain('aria-label="포천 쌀 · 접수 예정 · 다음 접수 · 2027-06-01');
  const undated = { ...row, id: "다른 사업", apply_start: null, apply_end: null };
  const unknown = render(undated);
  expect(unknown).toContain(">신청 기간 미확인</span>");
  expect(unknown).toContain('aria-label="포천 쌀 · 신청 기간 미확인');
  const ongoing = render({ ...undated, title: "포천 쌀 (상시 신청)" });
  expect(ongoing).toContain(">상시</span>");
  expect(ongoing).toContain('aria-label="포천 쌀 (상시 신청) · 상시 ·');
  vi.setSystemTime(new Date("2027-06-01T00:00:00Z"));
  expect(render(row)).toContain(">D-29</span>");
  vi.setSystemTime(new Date("2027-12-01T00:00:00Z"));
  expect(render(row)).toContain(">마감됨</span>");
});

it.each([
  ["2027-03-31T14:59:59Z", march.end, 0, "접수 중"],
  ["2027-03-31T15:00:00Z", june.end, null, "다음 접수"],
  ["2027-05-31T15:00:00Z", june.end, 29, "접수 중"],
  ["2027-09-15T00:00:00Z", september.end, 15, "접수 중"],
  ["2027-11-30T14:59:59Z", november.end, 0, "접수 중"],
  ["2027-11-30T15:00:00Z", november.end, null, "접수 종료"],
] as const)("두 주소의 검색·목록 카드는 해당 분기를 표시한다 %s", (time, endDate, dday, label) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(time));
  for (const row of [{ ...main, id: mainId }, { ...main, ...old, id: oldId }]) {
    const input = { ...row, source: "포천시", title: "포천 쌀" } as unknown as WelfareProgram;
    const card = welfareToDisplay(input);
    expect(card).toMatchObject({ endDate, dday, isClosed: label === "접수 종료" });
    expect(card.summaryShort).toContain(label);
    if (label === "다음 접수") expect(card.closesAt).toBeNull();
    expect(input.apply_end).toBe(march.end);
    expect(welfareToDisplay({ ...input, id: "다른 사업" }).endDate).toBe(march.end);
  }
});

afterEach(() => { vi.useRealTimers(); read.mockReset(); });

async function lookup(time: string, id = mainId, row = main, type = "welfare") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(time));
  if (id === oldId) read.mockResolvedValueOnce({ data: old });
  read.mockResolvedValueOnce({ data: row });
  return GET(new Request("https://www.keepioo.com/api/app-policy-updates/change?path=/" + type + "/" + id));
}

it.each([
  ["2027-02-28T14:59:59Z", null, march],
  ["2027-02-28T15:00:00Z", march, june],
  ["2027-03-31T14:59:59Z", march, june],
  ["2027-03-31T15:00:00Z", null, june],
  ["2027-06-01T00:00:00Z", june, september],
  ["2027-07-01T00:00:00Z", null, september],
  ["2027-09-30T14:59:59Z", september, november],
  ["2027-10-01T00:00:00Z", null, november],
  ["2027-11-30T14:59:59Z", november, null],
  ["2027-11-30T15:00:00Z", null, null],
  ["2028-03-01T00:00:00Z", null, null],
] as const)("한국 날짜로 진행 중인 접수와 다음 접수를 구분한다 %s", async (time, current, next) => {
  const response = await lookup(time);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect((await response.json()).quarterly).toEqual({ current, next });
});

it("기존 주소와 대표 주소 모두 분기가 넘어가도 일회성 마감과 변경 비교값을 보존한다", async () => {
  for (const id of [oldId, mainId]) {
    const before = await (await lookup("2027-03-31T14:59:59Z", id)).json();
    const after = await (await lookup("2027-03-31T15:00:00Z", id)).json();
    expect(before.deadline).toBe(march.end);
    expect(after).toEqual({ ...before, quarterly: { current: null, next: june } });
  }
});

it.each([
  { source_id: "다른 번호" }, { source_code: "다른 출처" }, { source_url: main.source_url + "0" },
  { apply_start: "2027-03-02" }, { apply_end: "2027-03-30" },
])("검증한 원문이나 일정이 바뀌면 분기 알림을 제공하지 않는다 %j", async change => {
  const response = await lookup("2027-02-01", mainId, { ...main, ...change });
  expect(await response.json()).not.toHaveProperty("quarterly");
});

it("다른 주소나 대출, 변경된 대표 일정에는 분기 정보를 추가하지 않는다", async () => {
  const other = "12345678-1234-1234-1234-123456789abc";
  for (const response of [
    await lookup("2027-02-01", other),
    await lookup("2027-02-01", mainId, main, "loan"),
    await lookup("2027-02-01", oldId, { ...main, apply_end: "2027-04-01" }),
  ]) {
    expect(response.status).toBe(200);
    expect(await response.json()).not.toHaveProperty("quarterly");
  }
});
