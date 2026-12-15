import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ShareButton } from "@/components/share-button";

const nativeShare = vi.hoisted(() => vi.fn());
vi.mock("@capacitor/share", () => ({ Share: { share: nativeShare } }));
const host = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const copy = vi.fn();
const article = "https://www.keepioo.com/news/policy-brief-148973472";

async function openShare(native: boolean, share?: () => Promise<void>) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { share, clipboard: { writeText: copy } });
  vi.stubGlobal("Capacitor", { isNativePlatform: () => native });
  history.replaceState({}, "", "/news/policy-brief-148973472?source=private#part");
  root = createRoot(host);
  act(() => root.render(<ShareButton />));
  await act(async () => host.querySelector("button")!.click());
}
afterEach(() => {
  act(() => root.unmount());
  history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("앱 공유에는 기사 주소만 포함한다", async () => {
  await openShare(true);
  expect(nativeShare).toHaveBeenCalledWith(expect.objectContaining({ url: article }));
  expect(copy).not.toHaveBeenCalled();
});

it("앱 공유 창 실패 후 직접 복사할 수 있다", async () => {
  nativeShare.mockRejectedValueOnce(new Error());
  await openShare(true);
  expect(copy).not.toHaveBeenCalled();
  expect(host.textContent).toContain("링크 복사");
  await act(async () => host.querySelectorAll("button")[1].click());
  expect(copy).toHaveBeenCalledWith(article);
});

it("웹에서 공유 취소 시 기존 복사 내용을 덮어쓰지 않는다", async () => {
  await openShare(false, async () => { throw new DOMException("취소", "AbortError"); });
  expect(copy).not.toHaveBeenCalled();
});

it("복사 권한이 없으면 선택 가능한 주소를 보여준다", async () => {
  copy.mockRejectedValueOnce(new Error());
  await openShare(false);
  expect(host.querySelector("input")?.value).toBe(article);
});
