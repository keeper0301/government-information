import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { SavedPolicySearches } from "@/components/policy/saved-policy-searches";

it("검색 조건을 다시 열고 삭제할 수 있다", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const storageKey = "keepioo:saved-policy-searches";
  const current = { region: "서울", category: "주거", target: "전체", age: "", q: "청년 월세" };
  try {
    act(() => root.render(<SavedPolicySearches current={current} />));
    act(() => host.querySelector<HTMLButtonElement>("button")!.click());
    expect(host.querySelector("summary")?.textContent).toBe("저장한 검색 조건 1개");
    const link = new URL(host.querySelector("a")!.href);
    expect(link.pathname).toBe("/welfare");
    expect(Object.fromEntries(link.searchParams)).toEqual({ region: "서울", category: "주거", q: "청년 월세", sort: "recent" });
    expect(host.querySelector("button")?.disabled).toBe(true);
    act(() => host.querySelectorAll("button")[1].click());
    expect(host.querySelector("summary")).toBeNull();
    expect(localStorage.getItem(storageKey)).toBe("[]");
  } finally {
    act(() => root.unmount());
    host.remove();
    localStorage.removeItem(storageKey);
    vi.unstubAllGlobals();
  }
});
