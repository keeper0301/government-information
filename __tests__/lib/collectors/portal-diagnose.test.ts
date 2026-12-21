import {afterEach, expect, it, vi} from "vitest";
import {POST} from "@/app/api/collect/diagnose/route";
import https from "node:https";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("인증이 없으면 비교를 시작하지 않는다", async () => {
  vi.stubEnv("CRON_SECRET","test");
  const get = vi.spyOn(https,"get").mockImplementation(() => { throw new Error("금지"); });
  expect((await POST(new Request("https://example.com"))).status).toBe(401);
  expect(get).not.toHaveBeenCalled();
});

it("연결 실패 시 요청 주소와 비밀값을 노출하지 않는다", async () => {
  vi.stubEnv("CRON_SECRET","test");
  vi.stubEnv("DATA_GO_KR_API_KEY","secret-example");
  const get = vi.spyOn(https,"get").mockImplementation(() => { throw new Error("secret-example"); });
  const result = await POST(new Request("https://example.com", {headers:{authorization:"Bearer test"}}));
  expect(await result.text()).not.toContain("secret-example");
  expect(get).toHaveBeenCalledTimes(2);
});
