import { afterEach, beforeEach, expect, it, vi } from "vitest";
import collector from "@/lib/collectors/bizinfo";
import { runOneCollector } from "@/lib/collectors";

const first = Array.from({ length: 100 }, (_, i) => ({
  pblancId: "PBLN_" + i, pblancNm: "공고 " + i, totCnt: "101",
}));
const last = { pblancId: "PBLN_100", pblancNm: "마지막 공고", totCnt: "101" };
const page = (items = first) => Response.json({ jsonArray: items });
const request = vi.fn();

function database() {
  let state: Record<string, unknown> = { last_fetched_at: null };
  const log = {
    select: () => log, eq: () => log, maybeSingle: async () => ({ data: state }),
    upsert: vi.fn(async row => { state = { ...state, ...row }; return { error: null }; }),
  };
  const table = {
    select: () => table, in: async () => ({ data: [], error: null }),
    upsert: vi.fn<(rows: unknown[]) => Promise<{ error: string | null }>>().mockResolvedValue({ error: null }),
  };
  const db = { from: (name: string) => name === "source_fetch_log" ? log : table };
  const run = async () => {
    const result = runOneCollector(db as never, { ...collector, enabled: () => true });
    await vi.runAllTimersAsync();
    return result;
  };
  return { run, log, table, state: () => state };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", request.mockReset());
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it.each([
  ["[경북] 영농부산물 파쇄 지원", "농업 부산물 처리", "경북"],
  ["[부산] 해운대구 임차료 지원", "해운대구 소재 사업장", "부산"],
  ["[경기] 광주시 기업 모집", "경기도 광주시 소재 사업장", "경기"],
])("지역 이름이 일부 겹치는 공고도 신청 지역만 표시한다 %s", async (title, summary, area) => {
  const item = { pblancId: "공고", pblancNm: title, bsnsSumryCn: summary, totCnt: "1" };
  request.mockResolvedValueOnce(Response.json({ jsonArray: [item] }));
  const result = await collector.fetch({ lastFetchedAt: null }).next();
  expect(result.value).toMatchObject({ title, regionTags: [area], description: summary });
});

it("실제 두 지역의 지원 조건은 유지한다", async () => {
  const item = { pblancId: "공고", pblancNm: "[부산] 해운대구 협력사 모집", bsnsSumryCn: "해운대구와 대구광역시 소재 기업", totCnt: "1" };
  request.mockResolvedValueOnce(Response.json({ jsonArray: [item] }));
  const result = await collector.fetch({ lastFetchedAt: null }).next();
  expect(result.value).toMatchObject({ regionTags: expect.arrayContaining(["대구", "부산"]) });
});

it("두 번째 쪽 한도 초과 후 저장된 첫 쪽은 다시 쓰지 않는다", async () => {
  const { run, state, table } = database();
  request.mockResolvedValueOnce(page()).mockResolvedValueOnce(new Response(null, { status: 429 }));
  expect(await run()).toMatchObject({ collected: 100, error: expect.stringContaining("429") });
  expect(state().last_fetched_at).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
  request.mockResolvedValueOnce(page()).mockResolvedValueOnce(page([last]));
  expect(await run()).toMatchObject({ collected: 1, errors: 0 });
  expect(table.upsert.mock.calls.map(([items]) => items.length)).toEqual([100, 1]);
  expect(state().last_source_id).toBe(last.pblancId);
});

it("이미 저장한 쪽의 공고가 바뀌면 다시 검수한다", async () => {
  const { run } = database();
  request.mockResolvedValueOnce(page()).mockResolvedValueOnce(new Response(null, { status: 403 }));
  await run();
  request.mockResolvedValueOnce(page([{ ...first[0], pblancNm: "수정 공고" }, ...first.slice(1)]))
    .mockResolvedValueOnce(page([last]));
  expect((await run()).collected).toBe(101);
});

it("통신 실패 시 간격을 늘리고 인증 오류에서는 멈춘다", async () => {
  const times: number[] = [];
  const { run } = database();
  request.mockImplementation(async () => {
    times.push(Date.now());
    return new Response(null, { status: times.length < 3 ? 503 : 401 });
  });
  expect((await run()).error).toContain("401");
  expect(times).toHaveLength(3);
  expect(times[2] - times[1]).toBeGreaterThan(times[1] - times[0]);
});

it.each([[], [first[0]], [{ ...last, totCnt: "102" }]])("잘못된 뒷쪽은 완료로 기록하지 않는다 %j", async (...items) => {
  const { run, state } = database();
  request.mockResolvedValueOnce(page()).mockResolvedValueOnce(page(items as typeof first));
  expect((await run()).error).toBeTruthy();
  expect(state().last_fetched_at).toBeNull();
});

it("정기 수집에서 전체 건수가 빠지면 진행 시각을 넘기지 않는다", async () => {
  const { run, state } = database();
  request.mockResolvedValueOnce(Response.json({ jsonArray: [{ pblancId: "공고", pblancNm: "제목" }] }));
  expect((await run()).error).toContain("전체 건수");
  expect(state().last_fetched_at).toBeNull();
});

it("저장 오류가 있으면 해당 쪽부터 다시 처리한다", async () => {
  const { run, table, state } = database();
  table.upsert.mockResolvedValue({ error: "저장 실패" });
  vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    request.mockResolvedValueOnce(page());
    expect((await run()).errors).toBeGreaterThan(0);
    expect(state().last_fetched_at).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    table.upsert.mockResolvedValue({ error: null });
    request.mockResolvedValueOnce(page()).mockResolvedValueOnce(page([last]));
    expect((await run()).collected).toBe(101);
  } finally { vi.restoreAllMocks(); }
});
