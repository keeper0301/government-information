"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { ADSENSE_REVIEW_MODE } from "@/lib/adsense-review-mode";

function AppHomeNotice({ failed = false }: { failed?: boolean }) {
  return (
    <section aria-label="맞춤 정책 준비" className="mb-6 rounded-3xl border border-blue-100 bg-white p-5">
      <p role="status">{failed ? "맞춤 정책 화면을 열지 못했어요." : "내 관심 정책을 준비하고 있어요."}</p>
      <div className="flex flex-wrap items-center gap-4 text-blue-700">
        <Link className="inline-flex min-h-11 items-center" href="/welfare">전체 정책 찾기</Link>
        {failed && <button type="button" className="min-h-11" onClick={() => window.location.reload()}>다시 시도</button>}
      </div>
    </section>
  );
}

// 추천 화면 파일을 받지 못해도 기존 홈과 전체 정책 목록은 계속 이용할 수 있습니다.
function AppHomeUnavailable() { return <AppHomeNotice failed />; }
const AppPolicyHome = dynamic(
  () => import("./app-policy-home").then(module => module.AppPolicyHome).catch(() => AppHomeUnavailable),
  { loading: () => <AppHomeNotice /> },
);
function nativeApp() {
  const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() === true;
}

const preferenceKey = "keepioo:policy-search-preference";
const regions = ["전체", "전국", "서울", "경기", "인천", "강원", "충북", "충남", "세종", "대전",
  "전북", "전남광주통합특별시", "경북", "경남", "대구", "울산", "부산", "제주"];
const categories = ["전체", "생계", "의료", "양육", "교육", "취업", "주거", "문화", "창업"];
function subscribe(onChange: () => void) {
  window.addEventListener("pageshow", onChange);
  window.addEventListener("storage", onChange);
  window.addEventListener(preferenceKey, onChange);
  return () => {
    window.removeEventListener("pageshow", onChange);
    window.removeEventListener("storage", onChange);
    window.removeEventListener(preferenceKey, onChange);
  };
}
const initialPreference = () => "";
const readPreference = () => {
  try { return localStorage.getItem(preferenceKey) ?? ""; } catch { return ""; }
};

export function HomePolicyFinder() {
  const saved = useSyncExternalStore(subscribe, readPreference, initialPreference);
  const isApp = useSyncExternalStore(subscribe, nativeApp, () => false);
  if (isApp) return <AppPolicyHome />;
  const [region, category] = saved.split("|");
  const regionValue = regions.includes(region) ? region : "전체";
  const categoryValue = categories.includes(category) ? category : "전체";
  const preferred = regionValue !== "전체" || categoryValue !== "전체";
  const filters = new URLSearchParams({ region: regionValue, category: categoryValue });
  const field = "mt-1 min-h-12 w-full rounded-xl border border-grey-300 bg-white px-3 text-base";
  if (ADSENSE_REVIEW_MODE) {
    const guideLinks = [
      ["신청 가이드", "/guides"],
      ["청년", "/c/youth"],
      ["어르신", "/c/senior"],
      ["소상공인", "/c/business"],
      ["주거", "/c/housing"],
    ];
    return <div className="mb-5 max-w-2xl rounded-2xl border border-blue-100 bg-white p-4 sm:p-5">
      <p className="text-sm font-semibold text-grey-900">신청 전에 확인할 기준</p>
      <p className="mt-2 text-sm leading-relaxed text-grey-700">자격, 서류, 중복 제한, 마감 확인 순서는 대표 가이드에 정리되어 있습니다. 금액과 접수 상태는 담당 기관의 최신 공고가 기준입니다.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {guideLinks.map(([label, href]) => <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-full bg-blue-50 px-4 text-sm font-semibold text-blue-800 no-underline">{label}</Link>)}
      </div>
    </div>;
  }
  return <div className="mb-5 max-w-2xl rounded-2xl border border-blue-100 bg-white p-4 sm:p-5">
    <form key={saved} action="/welfare" method="get" role="search" aria-label="지원정책 찾기" onSubmit={event => {
      const data = new FormData(event.currentTarget);
      try { localStorage.setItem(preferenceKey, `${data.get("region")}|${data.get("category")}`); } catch { /* 기기 저장이 차단돼도 검색합니다. */ }
    }}>
      <label className="block text-sm font-semibold text-grey-900">지원정책 검색
        <input name="q" type="search" maxLength={100} placeholder="예: 청년 월세" className={field} />
      </label>
      <div className="my-3 grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="home-policy-region" className="block text-sm font-semibold text-grey-900">지역</label>
          <select id="home-policy-region" name="region" className={field} defaultValue={regionValue}>
            {regions.map(value => <option key={value} value={value}>{value === "전체" ? "전체 지역" : value}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="home-policy-category" className="block text-sm font-semibold text-grey-900">분야</label>
          <select id="home-policy-category" name="category" className={field} defaultValue={categoryValue}>
            {categories.map(value => <option key={value} value={value}>{value === "전체" ? "전체 분야" : value}</option>)}
          </select>
        </div>
      </div>
      <button type="submit" className="min-h-12 w-full rounded-xl bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800">정책 찾기</button>
    </form>
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
      {preferred && <Link href={`/welfare?${filters}&sort=recent`} className="inline-flex min-h-11 items-center text-sm text-blue-700 underline">내 관심 조건의 새 정책</Link>}
      {preferred && <Link href={`/welfare?${filters}`} className="inline-flex min-h-11 items-center text-sm text-blue-700 underline">내 관심 조건의 마감순 정책</Link>}
      {preferred && <button type="button" className="min-h-11 text-sm text-grey-700 underline" onClick={() => {
        try {
          localStorage.removeItem(preferenceKey);
          window.dispatchEvent(new Event(preferenceKey));
        } catch { /* 기기 저장이 차단된 경우 현재 선택을 유지합니다. */ }
      }}>관심 조건 지우기</button>}
      <Link href="/calendar" className="inline-flex min-h-11 items-center text-sm text-blue-700 underline">신청 일정</Link>
      <Link href="/news" className="inline-flex min-h-11 items-center text-sm text-blue-700 underline">정책뉴스</Link>
    </div>
  </div>;
}
