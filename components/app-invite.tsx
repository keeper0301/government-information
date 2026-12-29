"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore, useState } from "react";
import { useDeadlineClock } from "./policy/program-deadline";

const hideUntil = "keepioo:install:hide-until";
const packageId = "com.keepioo.app";
const headings = {
  home: "키피오 앱에서 마감 전날 알림을 받아보세요",
  news: "이 기사를 키피오 앱에서 읽어보세요",
  policy: "관심 정책을 휴대폰에 저장하세요",
};

type Props = {
  newsArticle?: boolean;
  home?: boolean;
  loggedIn?: boolean;
  reminderDate?: string | null;
};

// 기기의 시간대와 관계없이 앱과 같은 한국 시간 전날 오전 9시까지만 안내합니다.
function reminderTime(date?: string | null) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = Date.parse(date);
  // 날짜만 읽으면 세계 표준시 자정이므로 한국 시간으로는 오전 9시입니다.
  return Number.isFinite(day) && new Date(day).toISOString().startsWith(date) ? day - 86_400_000 : null;
}

export function AppInvite({ newsArticle = false, home = false, loggedIn, reminderDate }: Props) {
  const path = usePathname();
  const [closed, setClosed] = useState(false);
  const visibility = useSyncExternalStore(subscribe, inviteVisibility, () => "hidden" as const);
  const cutoff = !closed && (visibility === "normal" || visibility === "screen") ? reminderTime(reminderDate) : null;
  const now = useDeadlineClock(cutoff);
  const reminder = cutoff !== null && now !== null && now < cutoff;
  if (home && path !== "/") return null;
  const kind = home ? "home" : /^\/(news|welfare|loan|policy)\/[a-zA-Z0-9_-]+\/?$/.exec(path)?.[1];
  // 오류·비공개 화면도 기사 주소를 사용하므로 실제 기사 본문에서만 뉴스 설치 안내를 표시합니다.
  if (visibility === "hidden" || !kind || (kind === "news") !== newsArticle) return null;
  // 설치 유입을 구분하되 정책 번호나 사용자의 검색 조건은 보내지 않습니다.
  const campaign = kind === "home" || kind === "news" ? kind : "policy";
  const policy = campaign === "policy";
  const heading = policy && reminder ? "키피오 앱에서 마감 전날 알림을 설정하세요" : headings[campaign];
  const description = policy
    ? (loggedIn ? "앱에서 이 정책을 따로 저장하고 신청 상태를 관리하세요."
      : "웹에서 찜하려면 로그인이 필요해요. 앱에서는 로그인 없이 이 정책을 저장할 수 있어요.")
    : home ? "관심 정책을 로그인 없이 저장하고, 마감일이 확인된 공고에 알림을 설정하세요."
      : "로그인 없이 관심 정책과 신청 상태를 관리할 수 있어요.";
  const referrer = encodeURIComponent("utm_source=keepioo&utm_medium=web&utm_campaign=" + campaign);
  const store = "https://play.google.com/store/apps/details?id=" + packageId + "&referrer=" + referrer;
  // 앱은 상세 주소만 처리합니다. 홈은 설치 안내를 닫으면 버튼도 남기지 않습니다.
  if (home && (closed || visibility === "openOnly")) return null;
  const open = "intent://www.keepioo.com" + path + "#Intent;scheme=https;package=" + packageId
    + ";S.browser_fallback_url=" + encodeURIComponent(store) + ";end";
  // 설치 안내를 닫은 뒤에도 사용자가 직접 해당 글을 앱으로 보낼 수 있습니다.
  if (closed || visibility === "openOnly") return (
    <a href={open} className={`mx-auto my-3 block w-fit px-4 py-3 font-semibold text-blue-700 ${policy ? "order-last" : ""}`}>앱에서 열기</a>
  );
  return (
    <aside aria-label="키피오 앱 안내" className={`mx-auto rounded-2xl bg-blue-50 p-5 text-slate-900 ${policy ? "order-last basis-full min-w-0" : "my-6 max-w-lg"}`}>
      <div className="flex items-center justify-between gap-3">
        <strong>{heading}</strong>
        <button className="min-h-11 min-w-11 shrink-0 text-sm"
          aria-label={visibility === "screen" ? "현재 화면에서 앱 안내 닫기" : "앱 안내 7일간 닫기"} onClick={() => {
          setClosed(true);
          if (visibility === "screen") return;
          try { localStorage.setItem(hideUntil, String(Date.now() + 7 * 86400000)); }
          catch { /* 현재 화면에서는 닫힌 상태를 유지합니다. */ }
        }}>{visibility === "screen" ? "이 화면에서 닫기" : "닫기"}</button>
      </div>
      <p className="mb-4 text-sm">{description}</p>
      {!home && /\bwv\b/i.test(navigator.userAgent) &&
        <p className="mb-3 text-sm">앱이 열리지 않으면 메신저 메뉴에서 외부 브라우저로 열어 주세요.</p>}
      <div className="flex flex-wrap items-center gap-3">
        {!home && <a href={open} className="rounded-xl bg-blue-700 px-4 py-3 text-white">앱에서 열기</a>}
        <a href={store} className={home ? "rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white" : "p-3 font-medium text-blue-800"}>
          구글 플레이에서 설치
        </a>
      </div>
    </aside>
  );
}

function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  return () => window.removeEventListener("storage", refresh);
}

function inviteVisibility(): "hidden" | "openOnly" | "screen" | "normal" {
  const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (!/Android/i.test(navigator.userAgent)
    || cap?.isNativePlatform?.()) return "hidden";
  if (/\bwv\b/i.test(navigator.userAgent)
    && !/\b(KAKAOTALK|Telegram)\b/i.test(navigator.userAgent)) return "hidden";
  try { return Number(localStorage.getItem(hideUntil)) > Date.now() ? "openOnly" : "normal"; }
  // 저장소 접근이 차단돼도 사용자가 직접 누르는 앱 연결은 유지합니다.
  catch { return "screen"; }
}
