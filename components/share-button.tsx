"use client";

import { useState } from "react";

function shareAddress() {
  const { pathname, href } = window.location;
  // 공개 상세 화면은 앱에서 인증된 주소로 통일하고 검색 조건과 추적 정보는 제외합니다.
  return /^\/(news|welfare|loan|policy)\/[A-Za-z0-9_-]+\/?$/.test(pathname)
    ? "https://www.keepioo.com" + pathname
    : href;
}

export function ShareButton() {
  const [sharing, setSharing] = useState(false);
  const [alternative, setAlternative] = useState<"none" | "copy" | "done" | "select">("none");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareAddress());
      setAlternative("done");
    } catch {
      setAlternative("select");
    }
  }

  async function handleShare() {
    if (sharing) return;
    setSharing(true);
    setAlternative("none");
    const url = shareAddress();
    const title = document.title;
    const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    try {
      if (cap?.isNativePlatform?.()) {
        const { Share } = await import("@capacitor/share");
        await Share.share({ title, url });
      } else if (navigator.share) {
        await navigator.share({ title, url });
      } else {
        await copyLink();
      }
    } catch (error) {
      // 취소 또는 실패 시 자동 복사로 기존 내용을 덮어쓰지 않습니다.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setAlternative("copy");
    } finally {
      // 공유창이 닫히면 취소한 경우에도 다시 시도할 수 있다.
      setSharing(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={handleShare} disabled={sharing} aria-busy={sharing}
        className="inline-flex min-h-12 items-center justify-center px-4 py-2 border border-slate-400 bg-white text-slate-900 text-base font-semibold rounded-xl hover:bg-grey-200 transition-colors cursor-pointer disabled:opacity-60">
        공유하기
      </button>
      {alternative === "copy" && (
        <button type="button" className="min-h-12 px-3 text-base font-semibold text-blue-800" onClick={copyLink}>링크 복사</button>
      )}
      {alternative === "done" && <span role="status">링크를 복사했습니다.</span>}
      {alternative === "select" && (
        <label className="w-full text-sm">주소를 길게 눌러 복사하세요.
          <input className="block w-full rounded border p-2" readOnly value={shareAddress()}
            onFocus={event => event.currentTarget.select()} />
        </label>
      )}
    </div>
  );
}
