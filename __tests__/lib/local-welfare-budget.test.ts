import { afterEach, beforeEach, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
const direct = vi.hoisted(() => vi.fn());
vi.mock("undici", () => ({ fetch: direct }));

it("운영 포털 조회는 기존 인증과 한도 검사를 지키고 통신을 분리한다", async () => {
  vi.stubEnv("VERCEL", "1");
  try {
    direct.mockResolvedValue(new Response("<totalCount>0</totalCount>"));
    request.mockResolvedValue(new Response("<totalCount>0</totalCount>"));
    await collect();
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(direct.mock.invocationCallOrder[0]);
    expect(request).not.toHaveBeenCalled();
    expect(direct).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
});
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

it("거절된 쪽과 포털 코드만 기록하고 인증 정보와 원문은 남기지 않는다", async () => {
  request.mockResolvedValueOnce(new Response("<totalCount>101</totalCount><servList><servId>1</servId></servList>"))
    .mockResolvedValueOnce(new Response("<returnReasonCode>30</returnReasonCode><errMsg>비밀키</errMsg>", { status: 400 }));
  await expect(collect()).rejects.toThrow(/^지자체 복지 목록 응답 오류 400 \(2쪽, 포털 코드 30\)$/);
  expect(request).toHaveBeenCalledTimes(2);
});

it("일시적인 목록 서버 장애는 같은 쪽만 한 번 다시 요청하고 사용량도 두 번 기록한다", async () => {
  request.mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(new Response("<totalCount>0</totalCount>"));
  await expect(collect()).resolves.toBeUndefined();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][0]).toEqual(request.mock.calls[0][0]);
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("장애가 계속돼도 세 번째 요청을 보내지 않는다", async () => {
  request.mockImplementation(async () => new Response("", { status: 502 }));
  await expect(collect()).rejects.toThrow("502 (1쪽, 일시 장애 재시도 가능)");
  expect(request).toHaveBeenCalledTimes(2);
});

it("서버가 대기를 지시한 경우 즉시 다시 요청하지 않는다", async () => {
  request.mockResolvedValue(new Response("", { status: 503, headers: { "Retry-After": "120" } }));
  await expect(collect()).rejects.toThrow("503");
  expect(request).toHaveBeenCalledTimes(1);
});

it("숫자 코드가 없는 인증 거절도 원문 대신 정해진 사유만 남긴다", async () => {
  request.mockResolvedValue(new Response("SERVICE_KEY_IS_NOT_REGISTERED_ERROR serviceKey=비밀", { status: 400 }));
  await expect(collect()).rejects.toThrow(/^지자체 복지 목록 응답 오류 400 \(1쪽, 인증키 미등록\)$/);
  expect(request).toHaveBeenCalledTimes(1);
});

it("다시 요청하기 전 일일 한도가 소진되면 전송하지 않는다", async () => {
  rpc.mockResolvedValueOnce({ data: "ok" }).mockResolvedValueOnce({ data: "daily" });
  request.mockResolvedValue(new Response("", { status: 504 }));
  await expect(collect()).rejects.toThrow("일일");
  expect(request).toHaveBeenCalledTimes(1);
});

it("포털 코드 10은 허용된 오류명만 구분한다", async () => {
  request.mockResolvedValue(new Response("<returnReasonCode>10</returnReasonCode><errMsg>INVALID_REQUEST_PARAMETER_ERROR 비밀</errMsg>", {status:400}));
  await expect(collect()).rejects.toThrow(/^지자체 복지 목록 응답 오류 400 \(1쪽, 포털 코드 10, 요청 변수 오류\)$/);
  expect(request).toHaveBeenCalledTimes(1);
});

it("인증 거부 문구가 있는 서버 장애는 반복하지 않는다",async()=>{
  request.mockImplementation(async()=>new Response("Unauthorized", {status:503}));
  await expect(collect()).rejects.toThrow("포털 코드 없음");
  expect(request).toHaveBeenCalledTimes(1);
});
