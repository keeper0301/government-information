"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

type ListType = "welfare" | "loan";

// 목록 카드는 일반 링크로 이동하므로 문서가 열린 시점의 출처만 사용한다.
// 다른 상세로 화면만 바뀌었다면 이전 문서의 검색 조건을 재사용하지 않는다.
function readReferrer() {
  const entry = performance.getEntriesByType?.("navigation")[0];
  if (entry && new URL(entry.name).pathname !== location.pathname) return "";
  return document.referrer;
}

// 출처는 문서가 열린 뒤 바뀌지 않는다. 서버에서는 기본 목록만 표시한다.
const subscribe = () => () => {};
const serverReferrer = () => "";

function listHref(type: ListType, referrer: string) {
  const path = "/" + type;
  if (!referrer) return path;
  let from: URL;
  try {
    from = new URL(referrer);
  } catch {
    return path;
  }
  if (from.origin !== location.origin || from.pathname !== path) return path;

  // 목록이 실제로 읽는 조건만 한 번씩 전달한다. 이동할 주소는 출처에서 가져오지 않는다.
  const allowed = ["region", "target", "category", "q", "page"];
  if (type === "welfare") allowed.push("age", "sort");
  const params = new URLSearchParams();
  for (const [key, value] of from.searchParams) {
    if (!allowed.includes(key) || !value || from.searchParams.getAll(key).length !== 1) continue;
    if (key === "page" && (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))) continue;
    if (key === "sort" && value !== "recent") continue;
    params.set(key, value);
  }
  return params.size ? path + "?" + params : path;
}

export function ProgramListReturn({ type }: { type: ListType }) {
  const referrer = useSyncExternalStore(subscribe, readReferrer, serverReferrer);
  const href = listHref(type, referrer);
  const label = type === "welfare" ? "복지 지원사업" : "대출·지원금";
  return (
    <Link href={href} prefetch={false}
      className="inline-flex min-h-11 items-center font-medium text-blue-700 no-underline hover:underline">
      {href.includes("?") ? "← 보던 목록으로" : label}
    </Link>
  );
}
