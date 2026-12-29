import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { AppInvite } from "@/components/app-invite";

import { BookmarkButton } from "@/components/bookmark-button";
import { readFileSync } from "node:fs";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: vi.fn(), useRouter: () => ({ push }) }));
vi.mock("@/lib/bookmarks", () => ({}));
vi.mock("@/lib/supabase/client", () => ({}));
afterEach(() => {
  localStorage.removeItem("keepioo:install:hide-until");
  vi.unstubAllGlobals();
});

it.each([
  ["Android Chrome", "/news/policy-brief-148973472", true, true],
  ["Android Chrome", "/news/policy-brief-148973472", false, false],
  ["Android Chrome", "/welfare/abc-123", true],
  ["Android Chrome", "/admin/news", false],
  ["Android Chrome", "/news/a;other", false],
  ["Android wv KAKAOTALK/12", "/news/abc", true, true],
  ["Android wv Telegram", "/news/abc", true, true],
  ["Android wv KAKAOTALK/12", "/welfare/abc", true],
  ["Android wv Telegram", "/loan/abc", true],
  ["Android wv", "/welfare/abc", false],
  ["Android wv KAKAOTALK/12", "/news/abc", false],
  ["Android wv", "/news/abc", false, true],
  ["iPhone", "/news/abc", false, true],
  ["Android Chrome", "/news", false],
])("앱 안내 노출과 연결 주소 검사 %s %s", (userAgent, path, show, newsArticle = false) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { userAgent });
  vi.mocked(usePathname).mockReturnValue(path);
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    act(() => root.render(<AppInvite newsArticle={newsArticle} />));
    expect(Boolean(host.querySelector("aside"))).toBe(show);
    if (!show) return;
    const [open, store] = host.querySelectorAll("a");
    expect(open.href).toContain("intent://www.keepioo.com" + path + "#Intent;");
    expect(open.href).toContain(encodeURIComponent(store.href));
    expect(store.href).not.toContain(path.split("/").pop());
    act(() => host.querySelector("button")!.click());
    act(() => root.render(<AppInvite newsArticle={newsArticle} key="다시 열기" />));
    expect(host.querySelector("aside")).toBeNull();
    expect(host.querySelectorAll("a")).toHaveLength(1);
    expect(host.querySelector("a")?.href).toBe(open.href);
    expect(host.querySelector("a")?.textContent).toBe("앱에서 열기");
  } finally { act(() => root.unmount()); }
});

it("다른 탭에서 닫아도 현재 글 열기는 유지하고 만료 후 설치 안내를 복구한다", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { userAgent: "Android wv KAKAOTALK/12" });
  vi.mocked(usePathname).mockReturnValue("/policy/abc");
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    act(() => root.render(<AppInvite />));
    for (const delta of [60000, -1]) {
      localStorage.setItem("keepioo:install:hide-until", String(Date.now() + delta));
      act(() => { window.dispatchEvent(new Event("storage")); });
      expect(host.querySelectorAll("a")).toHaveLength(delta > 0 ? 1 : 2);
      expect(host.querySelector("a")?.href).toContain("intent://www.keepioo.com/policy/abc#");
    }
  } finally { act(() => root.unmount()); }
});

it("저장소가 차단돼도 현재 기사를 앱으로 열고 화면에서 안내를 닫을 수 있다", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { userAgent: "Android Chrome" });
  vi.mocked(usePathname).mockReturnValue("/news/policy-brief-148973472");
  const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("차단"); });
  const write = vi.spyOn(Storage.prototype, "setItem");
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    act(() => root.render(<AppInvite newsArticle />));
    expect(host.querySelector("a")?.href).toContain("intent://www.keepioo.com/news/policy-brief-148973472#Intent;");
    const close = host.querySelector("button")!;
    expect(close.getAttribute("aria-label")).toContain("현재 화면");
    act(() => close.click());
    expect(host.querySelector("aside")).toBeNull();
    expect(write).not.toHaveBeenCalled();
    vi.stubGlobal("Capacitor", { isNativePlatform: () => true });
    act(() => root.render(<AppInvite newsArticle key="앱 내부" />));
    expect(host.querySelector("aside")).toBeNull();
    expect(host.querySelector("a")).toBeNull();
  } finally {
    read.mockRestore();
    write.mockRestore();
    act(() => root.unmount());
  }
});

it("없는 정책의 오류 화면까지 감싸는 공통 영역에서는 설치를 유도하지 않는다", async () => {
  expect(readFileSync("app/layout.tsx", "utf8").includes("<AppInvite")).toBe(false);
});

it.each(["welfare", "loan", "news"])("%s 연관 자료에는 안내를 넣지 않고 정책 저장 영역에만 표시한다", async kind => {
  const { RelatedPrograms } = await import("@/components/related-programs");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { userAgent: "Android Chrome" });
  vi.mocked(usePathname).mockReturnValue("/" + kind + "/abc-123");
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    const related = <RelatedPrograms programs={[]} />;
    act(() => root.render(related));
    expect(host.querySelector("aside")).toBeNull();
    if (kind !== "welfare" && kind !== "loan") return;
    const page = readFileSync("app/" + kind + "/[id]/page.tsx", "utf8");
    expect(page).toMatch(/<BookmarkButton[^>]*reminderDate=/);
    const render = (date: string | null, loggedIn = false) => act(() => root.render(<>
      <BookmarkButton key={String(loggedIn)} programType={kind} programId="abc-123" isLoggedIn={loggedIn} reminderDate={date} />
      {related}
    </>));
    render(null);
    expect(host.textContent).toContain("로그인 없이");
    expect(host.textContent).not.toContain("마감 전날");
    act(() => host.querySelector("button")!.click());
    expect(push).toHaveBeenCalledWith("/login?next=" + encodeURIComponent("/" + kind + "/abc-123"));
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2027-01-01T08:59:59+09:00"));
    try {
      render("2027-01-02", true);
      expect(host.textContent).toContain("마감 전날");
      expect(host.textContent).not.toContain("로그인 없이");
      act(() => { vi.advanceTimersByTime(1000); });
      expect(host.textContent).not.toContain("마감 전날");
    } finally { vi.useRealTimers(); }
    const links = host.querySelectorAll("a");
    expect(links.length).toBe(2);
    const store = new URL(links[1].href);
    expect(store.searchParams.get("id")).toBe("com.keepioo.app");
    expect(store.searchParams.get("referrer")).toBe("utm_source=keepioo&utm_medium=web&utm_campaign=policy");
    expect(links[0].href).toContain(encodeURIComponent(store.href));
  } finally { act(() => root.unmount()); }
});

it("공개 홈에는 설치 안내를 한 번만 넣는다", async () => {
  const page = readFileSync("app/page.tsx", "utf8");
  expect(page.match(/<AppInvite home\s*\/>/g)).toHaveLength(1);
  expect(page).toMatch(/<HomeEditorialShell\s*\/>\s*<AppInvite home\s*\/>\s*<\/main>/);
});

it("홈은 설치 링크만 제공하고 상세 화면과 7일 숨김을 공유한다", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { userAgent: "Android Chrome" });
  vi.mocked(usePathname).mockReturnValue("/");
  const host = document.createElement("div");
  const root = createRoot(host);
  const now = vi.spyOn(Date, "now").mockReturnValue(1800000000000);
  try {
    act(() => root.render(<AppInvite home />));
    expect(host.querySelectorAll("a")).toHaveLength(1);
    const link = new URL(host.querySelector("a")!.href);
    expect(link.origin + link.pathname).toBe("https://play.google.com/store/apps/details");
    expect([...link.searchParams]).toEqual([
      ["id", "com.keepioo.app"], ["referrer", "utm_source=keepioo&utm_medium=web&utm_campaign=home"],
    ]);
    expect(host.textContent).toContain("마감");
    act(() => host.querySelector("button")!.click());
    expect(host.childElementCount).toBe(0);
    const until = Date.now() + 7 * 86400000;
    expect(localStorage.getItem("keepioo:install:hide-until")).toBe(String(until));
    vi.mocked(usePathname).mockReturnValue("/welfare/abc");
    act(() => root.render(<AppInvite key="상세" />));
    expect(host.textContent).toBe("앱에서 열기");
    vi.mocked(usePathname).mockReturnValue("/");
    act(() => root.render(<AppInvite home key="홈" />));
    expect(host.childElementCount).toBe(0);
    now.mockReturnValue(until);
    act(() => root.render(<AppInvite home key="7일 후" />));
    expect(host.querySelectorAll("a")).toHaveLength(1);
  } finally { now.mockRestore(); act(() => root.unmount()); }
});

it.each([
  ["Android Chrome", "/", true], ["Android wv", "/", false], ["iPhone", "/", false],
  ["Windows", "/", false], ["Android Chrome", "/news/abc", false],
  ["Android Chrome", "/welfare/abc", false], ["Android Chrome", "/admin", false],
] as const)("앱 내부와 홈 이외의 화면에 홈 설치 버튼을 표시하지 않는다 %s %s", (userAgent, path, native) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { userAgent });
  vi.stubGlobal("Capacitor", { isNativePlatform: () => native });
  vi.mocked(usePathname).mockReturnValue(path);
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    act(() => root.render(<AppInvite home />));
    expect(host.childElementCount).toBe(0);
  } finally { act(() => root.unmount()); }
});
