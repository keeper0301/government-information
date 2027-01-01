import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ReconsentBanner } from "@/components/reconsent-banner";
import { Nav } from "@/components/nav";

vi.mock("@/components/user-menu", () => ({ UserMenu: () => null }));
vi.mock("@/components/notification-bell", () => ({ NotificationBell: () => null }));
vi.mock("@/lib/nav/nav-auth-state", () => ({
  getNavAuthState: async () => ({ loggedIn: false, isAdmin: false, alarmCount: 0 }),
}));

const route = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.current }));

let host: HTMLDivElement;
let root: Root;
const key = "reconsent-dismissed-until";
function show() {
  act(() => root.render(<ReconsentBanner missing={["privacy_policy", "terms"]} />));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  route.current = "/";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.removeItem(key);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("휴대폰에서는 실제 고정 메뉴 높이와 테두리만큼 안내를 내린다", async () => {
  await act(async () => {
    root.render(<><Nav /><ReconsentBanner missing={["privacy_policy", "terms"]} /></>);
  });
  const menu = host.querySelector("nav")!;
  const banner = host.querySelector('[role="status"]')!;
  expect(menu.classList.contains("fixed")).toBe(true);
  expect(menu.classList.contains("border-b")).toBe(true);
  const height = menu.firstElementChild!.className.match(/h-\[(\d+)px\]/)?.[1];
  expect(height).toBeDefined();
  expect(banner.classList.contains("max-md:relative")).toBe(true);
  expect(banner.classList.contains(`max-md:top-[${Number(height) + 1}px]`)).toBe(true);
});

it("휴대폰에서는 화면 상단을 가리지 않고 큰 화면에서만 고정한다", () => {
  show();
  const banner = host.querySelector('[role="status"]')!;
  expect(banner.classList.contains("sticky")).toBe(false);
  expect(banner.classList.contains("md:sticky")).toBe(true);
});

it("작은 화면의 확인 링크에 해당 약관과 동작을 표시한다", () => {
  show();
  const link = host.querySelector('a[href="/mypage"]')!;
  expect(link.textContent).toContain("개인정보처리방침·이용약관");
  expect(link.textContent).toContain("동의 기록 확인");
  expect(link.classList.contains("min-h-11")).toBe(true);
  expect(host.querySelectorAll("a")).toHaveLength(1);
  expect(host.querySelector("button")?.getAttribute("aria-label")).toBe("배너 닫기");
});

it("약관이 하나만 누락되면 해당 약관만 안내한다", () => {
  act(() => root.render(<ReconsentBanner missing={["terms"]} />));
  expect(host.textContent).toContain("이용약관");
  expect(host.textContent).not.toContain("개인정보처리방침");
});

it("닫으면 즉시 숨기고 24시간 뒤 다시 방문하면 표시한다", () => {
  vi.useFakeTimers();
  const now = Date.now();
  show();
  act(() => host.querySelector("button")!.click());
  expect(host.childElementCount).toBe(0);
  const until = now + 86_400_000;
  expect(localStorage.getItem(key)).toBe(new Date(until).toISOString());
  vi.setSystemTime(until - 1);
  show();
  expect(host.childElementCount).toBe(0);
  vi.setSystemTime(until);
  show();
  expect(host.querySelector('[role="status"]')).not.toBeNull();
});

it.each(["/mypage", "/admin/news", "/login", "/signup", "/auth/callback", "/onboarding"])(
  "%s에서는 안내가 나오지 않는다", path => {
    route.current = path;
    show();
    expect(host.childElementCount).toBe(0);
  },
);

it("동의 기록이 모두 있으면 표시하지 않는다", () => {
  act(() => root.render(<ReconsentBanner missing={[]} />));
  expect(host.childElementCount).toBe(0);
});
