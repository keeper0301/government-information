"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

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
  const [region, category] = saved.split("|");
  const regionValue = regions.includes(region) ? region : "전체";
  const categoryValue = categories.includes(category) ? category : "전체";
  const preferred = regionValue !== "전체" || categoryValue !== "전체";
  const filters = new URLSearchParams({ region: regionValue, category: categoryValue });
  const field = "mt-1 min-h-12 w-full rounded-xl border border-grey-300 bg-white px-3 text-base";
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
