import { expect, it, vi } from "vitest";
import { register } from "../../../instrumentation";
import { init } from "@sentry/nextjs";

vi.mock("@sentry/nextjs", () => ({init:vi.fn(), captureRequestError:vi.fn()}));

it.each(["nodejs", "edge"])("공공데이터포털에만 추적 정보 전송을 멈춘다 %s", async runtime => {
  vi.stubEnv("NEXT_RUNTIME",runtime);
  try {
    await register();
    const options = vi.mocked(init).mock.calls.at(-1)?.[0];
    const allowed = (url:string) => options?.tracePropagationTargets?.some(
      rule => typeof rule === "string" ? url.includes(rule) : rule.test(url)) ?? true;
    expect(allowed("https://apis.data.go.kr/B553701/test")).toBe(false);
    expect(allowed("https://apis.data.go.kr:443/")).toBe(false);
    expect(allowed("https://apis.data.go.kr.example.com/")).toBe(true);
    expect(allowed("https://www.keepioo.com/")).toBe(true);
  } finally { vi.unstubAllEnvs(); }
});
