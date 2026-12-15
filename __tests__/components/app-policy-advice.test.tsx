import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AppPolicyAdvice } from "@/components/app-policy-advice";

vi.mock("@/lib/supabase/env", () => ({ hasSupabaseAnonEnv: () => false }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/quota", () => ({ checkAndConsumeAiQuota: vi.fn() }));
vi.mock("@/lib/llm/gemini-news", () => ({ callGeminiNews: vi.fn() }));

it("지난 모집 안내를 서류보다 먼저 표시하고 유료 상담을 제안하지 않는다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubEnv("KEEPIO_APP_ADVICE_AI", "enabled");
  vi.stubEnv("GEMINI_API_KEY", "시험");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<AppPolicyAdvice />));
    const input = host.querySelector("input")!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(input, "청년 월세 서류는?");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => host.querySelector("button")!.click());
    const content = host.textContent ?? "";
    expect(content).toContain("마감된 모집입니다");
    expect(content.indexOf("임대차계약서")).toBeGreaterThan(content.indexOf("마감된 모집입니다"));
    expect(content).not.toContain("상담 1회 사용");
    expect(host.querySelector('a[href^="https://"]')).toBeTruthy();
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
