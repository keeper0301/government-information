import { parsePeriod } from "./collectors/bizinfo-items";

// 추천과 변경 알림에서 같은 신청 기간을 사용한다. 별도 접수 조건이 있으면 추정하지 않는다.
export function legacyPeriod(source: string | null, primary: string | null, period: string | null) {
  if (source !== "bizinfo" || (primary != null && (typeof primary !== "string" || primary.trim())) || typeof period !== "string" ||
    !/^20\d{2}-\d{2}-\d{2} *~ *20\d{2}-\d{2}-\d{2}$/.test(period)) return null;
  const { start, end } = parsePeriod(period);
  return start && end && start <= end ? { apply_start: start, apply_end: end } : null;
}
