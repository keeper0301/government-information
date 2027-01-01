"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

type ListType = "welfare" | "loan";

// 같은 공고가 추천과 일반 목록에 모두 나올 때만 탭 안에서 순번을 구분한다.
const occurrenceKey = "keepio:program-occurrence";

function matchingCards(card: HTMLAnchorElement) {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-program-row]"))
    .filter(item => item.pathname === card.pathname);
}

export function rememberProgram(event: React.MouseEvent<HTMLAnchorElement>) {
  const card = event.currentTarget;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (location.pathname !== "/loan" && location.pathname !== "/welfare") return;
  try {
    const index = matchingCards(card).indexOf(card);
    if (index > 0) sessionStorage.setItem(occurrenceKey, card.pathname + ":" + index);
    else sessionStorage.removeItem(occurrenceKey);
  } catch {
    // 저장이 차단되어도 상세 이동은 그대로 진행한다.
  }
}

// 목록이 실제로 그려진 뒤에만 이동한다. 사라진 공고에는 이동이 발생하지 않는다.
export function restoreProgram(card: HTMLAnchorElement | null) {
  if (!card || !location.hash.startsWith("#program-")) return;
  const target = location.pathname + "/" + location.hash.slice("#program-".length);
  if (card.pathname !== target) return;
  const frame = requestAnimationFrame(() => {
    if (!card.isConnected || location.pathname + "/" + location.hash.slice("#program-".length) !== target) return;
    const cards = matchingCards(card);
    if (cards[0] !== card) return;
    let selected = card;
    try {
      const saved = sessionStorage.getItem(occurrenceKey);
      selected = cards.find((_, index) => saved === target + ":" + index) ?? card;
      sessionStorage.removeItem(occurrenceKey);
    } catch {
      // 순번을 읽을 수 없으면 같은 공고 중 첫 번째를 사용한다.
    }
    selected.focus({ preventScroll: true });
    selected.scrollIntoView({ block: "center", behavior: "instant" });
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    selected.animate?.(
      [{ backgroundColor: "#dbeafe" }, { backgroundColor: "transparent" }],
      { duration: 1800, easing: reduced ? "steps(1, end)" : "ease-in" },
    );
  });
  return () => cancelAnimationFrame(frame);
}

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
  const list = params.size ? path + "?" + params : path;
  const [, section, id, extra] = location.pathname.split("/");
  if (section !== type || extra !== undefined || !/^[a-zA-Z0-9_-]+$/.test(id ?? "")) return list;
  if (from.search && !params.size) return path;
  return list + "#program-" + id;
}

export function ProgramListReturn({ type }: { type: ListType }) {
  const referrer = useSyncExternalStore(subscribe, readReferrer, serverReferrer);
  const href = listHref(type, referrer);
  const label = type === "welfare" ? "복지 지원사업" : "대출·지원금";
  return (
    <Link href={href} prefetch={false}
      className="inline-flex min-h-11 items-center font-medium text-blue-700 no-underline hover:underline">
      {href.includes("#program-") ? "← 보던 목록으로" : label}
    </Link>
  );
}
