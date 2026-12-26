import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/cron/news-ai-commentary-backfill/route";

const mocks = vi.hoisted(() => ({ alert: vi.fn(), from: vi.fn(), auth: vi.fn() }));
vi.mock("@/lib/notifications/telegram-ops-alert", () => ({ sendOpsAlertTelegram: mocks.alert }));
vi.mock("@/lib/cron-auth", () => ({ authorizeCronRequest: mocks.auth }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: mocks.from }) }));

const request = new Request("https://example.org");
const fetchMock = vi.fn();
const update = vi.fn();
const commentary = "지원 대상과 신청 기간을 확인한 뒤 관할 기관에 신청하세요. ".repeat(5).trim();
const response = (text: string) => Response.json({
  candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }],
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("GEMINI_API_KEY", "검사용");
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubGlobal("fetch", fetchMock);
  const data = Array.from({ length: 10 }, (_, id) => ({ id, title: "정책", body: "지원 내용" }));
  mocks.from.mockReturnValue({
    select: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(),
    neq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: async () => ({ data }),
    update: update.mockReturnThis(), eq: async () => ({ error: null }),
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each([[401, "authentication"], [403, "permission"], [429, "rate_or_quota"]])(
  "공통 장애 %i 발생 시 첫 묶음 뒤 중단하고 알린다", async (status, reason) => {
    fetchMock.mockResolvedValue({ ok: false, status });
    const result = await (await GET(request)).json();
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(result).toMatchObject({ ok: false, fetched: 10, updated: 0, llm_failed: 5, stop_reason: reason });
    expect(mocks.alert).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  },
);

it("일부 성공 후 한도 초과 시 이미 통과한 해설만 저장한다", async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 429 })
    .mockImplementation(async () => response(JSON.stringify({ commentary })));
  expect(await (await POST(request)).json()).toMatchObject({ ok: false, updated: 4, llm_failed: 1 });
  expect(update).toHaveBeenCalledTimes(4);
  expect(mocks.alert).toHaveBeenCalledTimes(1);
});

it("개별 오류는 재시도 대상으로 남기고 기존 짧은 해설 차단을 유지한다", async () => {
  fetchMock.mockResolvedValueOnce(response("잘못된 형식"))
    .mockResolvedValueOnce(response(JSON.stringify({ commentary: "너무 짧음" })))
    .mockImplementation(async () => response(JSON.stringify({ commentary })));
  const result = await (await GET(request)).json();
  expect(result).toMatchObject({ ok: true, updated: 9, sentinel_filled: 1, llm_failed: 1 });
  expect(fetchMock).toHaveBeenCalledTimes(10);
  expect(update).toHaveBeenCalledWith({ ai_commentary: commentary });
  expect(update).toHaveBeenCalledWith({ ai_commentary: "" });
  expect(mocks.alert).not.toHaveBeenCalled();
});

it("인증키가 비면 이전 서비스에 요청하지 않는다", async () => {
  vi.stubEnv("GEMINI_API_KEY", " ");
  vi.stubEnv("OPENAI_API_KEY", "이전키");
  expect((await (await GET(request)).json()).skipped).toContain("GEMINI_API_KEY");
  expect(mocks.from).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("권한 없는 호출은 조회 전에 거부한다", async () => {
  mocks.auth.mockReturnValue(new Response(null, { status: 401 }));
  expect((await GET(request)).status).toBe(401);
  expect(mocks.from).not.toHaveBeenCalled();
});
