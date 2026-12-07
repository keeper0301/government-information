"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

const storageKey = "keepioo:saved-policy-searches";
const fields = ["region", "category", "target", "age", "q"] as const;
const empty = () => "[]";
const limit = 8;

type SearchFilters = Record<(typeof fields)[number], string>;

function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(storageKey, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(storageKey, refresh);
  };
}

function read() {
  try { return localStorage.getItem(storageKey) ?? empty(); }
  catch { return empty(); }
}

function savedSearchQuery(filters: Partial<SearchFilters>) {
  const query = new URLSearchParams();
  for (const name of fields) {
    const value = filters[name]?.trim();
    if (value && (name === "q" || value !== "전체")) query.set(name, value);
  }
  return query.toString();
}

function parseSaved(raw: string): string[] {
  try {
    const values: unknown = JSON.parse(raw);
    if (!Array.isArray(values)) return [];
    // 저장 데이터로 외부 주소를 열지 않도록 지원하는 검색 조건만 다시 조립합니다.
    const queries = values.filter((value): value is string => typeof value === "string")
      .map(value => savedSearchQuery(Object.fromEntries(new URLSearchParams(value))));
    return [...new Set(queries.filter(Boolean))].slice(0, limit);
  } catch { return []; }
}

export function SavedPolicySearches({ current }: { current: SearchFilters }) {
  const queries = parseSaved(useSyncExternalStore(subscribe, read, empty));
  const currentQuery = savedSearchQuery(current);
  const alreadySaved = queries.includes(currentQuery);
  const [message, setMessage] = useState("");

  function update(query: string, save: boolean) {
    const latest = parseSaved(read());
    if (save && latest.includes(query)) return;
    if (save && latest.length >= limit) {
      setMessage("검색 조건은 8개까지 저장할 수 있어요. 기존 조건을 하나 삭제해 주세요.");
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(save ? [query, ...latest] : latest.filter(item => item !== query)));
      window.dispatchEvent(new Event(storageKey));
      setMessage(save ? "검색 조건을 저장했어요." : "저장한 조건을 삭제했어요.");
    } catch {
      setMessage("이 기기에서 검색 조건을 저장할 수 없어요.");
    }
  }

  if (!currentQuery && queries.length === 0) return null;
  return (
    <div className="mt-4">
      {currentQuery && (
        <button type="button" disabled={alreadySaved} onClick={() => update(currentQuery, true)}
          className="min-h-11 rounded-lg border border-grey-200 bg-white px-3 text-sm font-semibold text-blue-700 disabled:text-grey-600">
          {alreadySaved ? "저장된 검색 조건" : "이 검색 조건 저장"}
        </button>
      )}
      {queries.length > 0 && (
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-grey-900">저장한 검색 조건 {queries.length}개</summary>
          <ul className="grid gap-1">
            {queries.map(query => {
              const label = Array.from(new URLSearchParams(query).values()).join(" · ");
              return (
                <li key={query} className="flex items-center justify-between gap-4">
                  <Link href={`/welfare?${query}&sort=recent`} className="min-h-11 break-all py-2 text-sm text-blue-700 underline">
                    {label}
                  </Link>
                  <Link href={`/mypage/notifications?from=saved-search&${query}`}
                    aria-label={`${label} 신규 정책 알림 설정`}
                    className="min-h-11 shrink-0 py-2 text-sm text-blue-700 underline">알림 설정</Link>
                  <button type="button" aria-label={`${label} 검색 조건 삭제`} onClick={() => update(query, false)}
                    className="min-h-11 shrink-0 px-2 text-sm text-grey-700">삭제</button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      <p role="status" className="text-sm text-grey-600">{message}</p>
    </div>
  );
}
