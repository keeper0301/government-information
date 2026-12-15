import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AppPolicyHome } from "@/components/app-policy-home";
import { policyPool } from "@/lib/app-policy-pool";

vi.mock("@/lib/app-policy-pool", () => ({ policyPool: vi.fn() }));

it("가족 추천이 표시된 뒤 늦게 도착한 본인 추천은 가족 목록을 바꾸지 않는다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const key = "keepioo:app-preferences:v1";
  localStorage.setItem(key, JSON.stringify({ 지역: "서울" }));
  localStorage.setItem(key + ":family", JSON.stringify({ 지역: "강원" }));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const today = "2026-12-15";
  const result = (region: string) => ({ today, cards: [{
    id: region, region, title: region + " 주거 지원", category: "주거", apply_end: "2026-12-18",
    age_tags: null, occupation_tags: null, household_tags: null, household_target_tags: null,
    income_target_level: null, created_at: today,
  }] });
  // 본인 요청만 붙잡아 두고 가족 요청을 먼저 완료한다.
  let finishPersonal!: (data: ReturnType<typeof result>) => void;
  const personal = new Promise<ReturnType<typeof result>>(resolve => { finishPersonal = resolve; });
  vi.mocked(policyPool).mockImplementation(async region => region === "서울" ? personal : result(region));
  try {
    await act(async () => root.render(<AppPolicyHome />));
    expect(host.textContent).toContain("찾고 있어요");
    const switchTo = (label: string) => Array.from(host.querySelectorAll("button"))
      .find(button => button.textContent === label)!.click();
    await act(async () => switchTo("부모님·가족"));
    expect(host.textContent).toContain("강원 주거 지원");
    await act(async () => finishPersonal(result("서울")));
    expect(host.textContent).toContain("강원 주거 지원");
    expect(host.textContent).not.toContain("서울 주거 지원");
    await act(async () => switchTo("내 정책"));
    expect(host.textContent).toContain("서울 주거 지원");
    expect(host.textContent).not.toContain("강원 주거 지원");
  } finally {
    act(() => root.unmount());
    host.remove();
    localStorage.removeItem(key);
    localStorage.removeItem(key + ":family");
    vi.mocked(policyPool).mockReset();
    vi.unstubAllGlobals();
  }
});
