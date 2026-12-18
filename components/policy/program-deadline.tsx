"use client";

import { useEffect, useState, type ReactNode } from "react";
import { applicationStatus, type ProgramDeadline } from "@/lib/policy/application-deadline";

// 처음에는 서버 표시를 그대로 쓰고, 한국 자정과 종료 시각 중 빠른 쪽에서 갱신한다.
const DAY = 86_400_000;
const OFFSET = 9 * 3_600_000;

export function useDeadlineClock(until?: number | null | string) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!until) return;
    const times = typeof until === "string" ? until.split(",").map(Number) : [until];
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const time = Date.now();
      setNow(time);
      const next = times.find(t => t > time);
      if (next) {
        const midnight = DAY - (time + OFFSET) % DAY;
        timer = setTimeout(refresh, Math.min(midnight, next - time));
      }
    }
    refresh();
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [until]);
  return now;
}

export function currentDeadline(item: ProgramDeadline, now: number | null) {
  if (now === null || !item.closesAt || item.isClosed) return item;
  // 마감일 0시와 마감일 다음 날 0시를 구별하기 위해 원래 날짜를 사용한다.
  return applicationStatus(item.endDate ?? null, item.closesAt, now);
}

export function SearchDeadline(props: ProgramDeadline) {
  const { dday, isClosed } = currentDeadline(props, useDeadlineClock(props.closesAt));
  if (!isClosed && dday == null) return null;
  const label = isClosed || (dday ?? 0) < 0 ? "마감됨" : dday === 0 ? "오늘 마감" : "D-" + dday;
  return <span className="text-[11px] text-grey-500">{label}</span>;
}

export function OpenRecommendation({ closesAt, children }: { closesAt?: number | null; children: ReactNode }) {
  const now = useDeadlineClock(closesAt);
  if (closesAt != null && now !== null && now >= closesAt) return null;
  return <li>{children}</li>;
}

// 홈의 여러 카드는 다음 종료 시각 하나만 예약한다.
export function useOpenPrograms<T extends ProgramDeadline>(items: T[]) {
  const times = items.map(item => item.closesAt ?? 0).filter(Boolean).sort((a, b) => a - b);
  const tick = useDeadlineClock(times.join(","));
  return items.map(item => ({ ...item, ...currentDeadline(item, tick) })).filter(item => !item.isClosed);
}
