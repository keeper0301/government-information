import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { HomePolicyFinder } from "@/components/home-policy-finder";

vi.mock("@/components/app-policy-home", () => { throw new Error("추천 화면 연결 실패"); });

it("추천 화면을 받지 못해도 정책 목록과 다시 시도 버튼이 남는다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true });
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<HomePolicyFinder />));
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(host.textContent).toContain("맞춤 정책 화면을 열지 못했어요.");
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/welfare");
    expect(host.querySelector("button")?.textContent).toBe("다시 시도");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
