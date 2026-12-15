import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { AppInvite } from "@/components/app-invite";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));
afterEach(() => {
  localStorage.removeItem("keepioo:install:hide-until");
  vi.unstubAllGlobals();
});

it.each([
  ["Android Chrome", "/news/policy-brief-148973472", true],
  ["Android Chrome", "/welfare/abc-123", true],
  ["Android Chrome", "/admin/news", false],
  ["Android Chrome", "/news/a;other", false],
  ["Android wv", "/news/abc", false],
  ["iPhone", "/news/abc", false],
  ["Android Chrome", "/news", false],
])("앱 안내 노출과 연결 주소 검사 %s %s", (userAgent, path, show) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { userAgent });
  vi.mocked(usePathname).mockReturnValue(path);
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    act(() => root.render(<AppInvite />));
    expect(Boolean(host.querySelector("aside"))).toBe(show);
    if (!show) return;
    const [open, store] = host.querySelectorAll("a");
    expect(open.href).toContain("intent://www.keepioo.com" + path + "#Intent;");
    expect(open.href).toContain(encodeURIComponent(store.href));
    expect(store.href).not.toContain(path.split("/").pop());
    act(() => host.querySelector("button")!.click());
    act(() => root.render(<AppInvite key="다시 열기" />));
    expect(host.querySelector("aside")).toBeNull();
  } finally { act(() => root.unmount()); }
});
