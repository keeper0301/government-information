import { afterEach, beforeEach, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
const request = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", request);
  rpc.mockImplementation(async (_, args) => ({ data: args.action_name === "reserve" ? "ok" : args.action_name, error: null }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function collect() {
  const { default: collector } = await import("@/lib/collectors/local-welfare");
  for await (const item of collector.fetch({ lastFetchedAt: null })) void item;
}

it.each([429, 200])("일일 한도 오류를 한 번만 요청하고 차단한다 %i", async status => {
  request.mockImplementation(async () => new Response(
    "<returnReasonCode>22</returnReasonCode>", { status }));
  await expect(collect()).rejects.toThrow("일일");
  expect(request).toHaveBeenCalledTimes(1);
  expect(rpc.mock.calls[1][1].action_name).toBe("daily");
});

it("초당 제한은 하루 전체를 차단하지 않는다", async () => {
  request.mockImplementation(async () => new Response(
    "<returnReasonCode>23</returnReasonCode>", { status: 429 }));
  await expect(collect()).rejects.toThrow("일시");
  expect(request).toHaveBeenCalledTimes(1);
  expect(rpc.mock.calls[1][1].action_name).toBe("cooldown");
});

it.each(["daily", "cooldown", null])("예산이 없거나 조회 실패 시 외부 호출 중단 %s", async data => {
  rpc.mockResolvedValue({ data, error: data ? null : {} });
  request.mockResolvedValue(new Response("<totalCount>0</totalCount>"));
  await expect(collect()).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});

it("페이지마다 사용량을 확보하고 둘째 요청이 차단되면 중단한다", async () => {
  rpc.mockResolvedValueOnce({data:"ok"}).mockResolvedValueOnce({data:"daily"});
  request.mockImplementation(async () => new Response("<totalCount>501</totalCount><servList><servId>1</servId></servList>"));
  await expect(collect()).rejects.toThrow("일일");
  expect(request).toHaveBeenCalledTimes(1);
});

it("정상 0건은 성공으로 처리한다", async () => {
  request.mockResolvedValue(new Response("<totalCount>0</totalCount>"));
  await expect(collect()).resolves.toBeUndefined();
  expect(request).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("한도 초과 응답에 대기 시간이 있으면 서버에 전달한다", async () => {
  request.mockResolvedValue(new Response("", { status: 429, headers: { "Retry-After": "120" } }));
  await expect(collect()).rejects.toThrow("일시");
  expect(rpc.mock.calls[1][1].wait_seconds).toBe(120);
});

it("목록 기본 예산은 하루 9만 건이며 전송 오류를 자동 재시도하지 않는다", async () => {
  vi.stubEnv("LOCAL_WELFARE_DAILY_LIMIT", undefined);
  try {
    request.mockRejectedValue(new Error("전송 실패"));
    await expect(collect()).rejects.toThrow("연결 실패");
    expect(rpc.mock.calls[0][1].daily_limit).toBe(90_000);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("목록이 없는 오류 응답을 빈 수집 결과로 기록하지 않는다", async () => {
  request.mockResolvedValue(new Response("<resultCode>30</resultCode>"));
  await expect(collect()).rejects.toThrow("응답 오류");
  expect(request).toHaveBeenCalledTimes(1);
});
it("공식 목록 4841건을 실제 페이지 크기 100건으로 끝까지 읽는다", async () => {
  request.mockImplementation(async () => new Response("<totalCount>4841</totalCount><servList><servId>1</servId></servList>"));
  await collect();
  expect(request).toHaveBeenCalledTimes(49);
  const last = new URL(request.mock.calls[48][0]);
  expect(last.searchParams.get("pageNo")).toBe("49");
  expect(last.searchParams.get("numOfRows")).toBe("100");
});

it("승인 한도를 넘긴 설정은 전송 전에 거부한다", async () => {
  vi.stubEnv("LOCAL_WELFARE_DAILY_LIMIT", "100001");
  try {
    await expect(collect()).rejects.toThrow("설정 오류");
    expect(request).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

it("건수가 남았는데 목록이 비면 누락을 정상 완료로 처리하지 않는다", async () => {
  request.mockImplementation(async () => new Response("<totalCount>101</totalCount>"));
  await expect(collect()).rejects.toThrow("빈 페이지");
  expect(request).toHaveBeenCalledTimes(1);
});
