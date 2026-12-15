import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { HomePolicyFinder } from "@/components/home-policy-finder";
import { policyPool } from "@/lib/app-policy-pool";

vi.mock("@/lib/app-policy-pool", () => ({ policyPool: vi.fn() }));
vi.mock("@/lib/app-advice", () => ({ appAdvice: vi.fn() }));
vi.mock("@/lib/adsense-review-mode", () => ({ ADSENSE_REVIEW_MODE: true }));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it.each([true, false])("홈 최초 표시 후 앱과 웹을 구분한다 · 앱 여부 %s", async native => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("Capacitor", { isNativePlatform: () => native });
  localStorage.setItem("keepioo:app-preferences:v1", JSON.stringify({
    지역: "부산", 분야: "주거", 가구: "한부모", 나이대: "청년",
  }));
  vi.mocked(policyPool).mockResolvedValue({ cards: [], today: "2026-12-15" });
  const host = document.createElement("div");
  host.innerHTML = renderToString(<HomePolicyFinder />);
  expect(host.textContent).toContain("신청 전에 확인할 기준");
  expect(host.textContent).not.toContain("한부모");
  document.body.append(host);
  const error = vi.fn();
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(async () => {
      root = hydrateRoot(host, <HomePolicyFinder />, { onRecoverableError: error });
    });
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(error).not.toHaveBeenCalled();
    if (native) {
      expect(host.textContent).toContain("내 관심 정책");
      expect(host.textContent).toContain("공식 자료로 신청 준비 상담하기");
      expect(policyPool).toHaveBeenCalledExactlyOnceWith("부산", "주거");
    } else {
      expect(host.textContent).toContain("신청 전에 확인할 기준");
      expect(host.textContent).not.toContain("내 관심 정책");
      expect(policyPool).not.toHaveBeenCalled();
    }
  } finally {
    act(() => root?.unmount());
    host.remove();
  }
});
