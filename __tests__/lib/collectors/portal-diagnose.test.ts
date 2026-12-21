import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/collect/diagnose/route";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("운영 인증이 없으면 포털을 호출하지 않는다", async () => {
  vi.stubEnv("CRON_SECRET", "test");
  const get = vi.fn();
  vi.stubGlobal("fetch", get);
  expect((await POST(new Request("https://example.com"))).status).toBe(401);
  expect(get).not.toHaveBeenCalled();
});

it("포털 응답에 키가 섞여도 정해진 상태만 반환한다", async () => {
  vi.stubEnv("CRON_SECRET", "test");
  vi.stubEnv("DATA_GO_KR_API_KEY", "private-example");
  const get = vi.fn(async () => new Response(
    "<returnReasonCode>10</returnReasonCode>INVALID_REQUEST_PARAMETER_ERROR private-example",
    {status:400}));
  vi.stubGlobal("fetch", get);
  const result = await POST(new Request("https://example.com", {
    headers: {authorization:"Bearer test","x-portal-mode":"fetch"}
  }));
  expect(get).toHaveBeenCalledTimes(2);
  const body = await result.text();
  expect(body).toContain('"code":"10"');
  expect(body).not.toContain("private-example");
});
