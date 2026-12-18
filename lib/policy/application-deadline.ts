const DAY = 86_400_000;
const KOREA = 9 * 3_600_000;

// 저장된 마감일과 같은 날짜에 접수 종료 시각이 명시된 경우만 사용한다.
// 근무 시간, 문의 시간, 다른 회차의 날짜로 접수를 닫지 않는다.
export function applicationCloseTime(end: string | null, method: string | null) {
  if (!end || !method || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return null;
  const day = Date.parse(end);
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== end) return null;
  const [year, month, date] = end.split("-").map(Number);
  const pattern = /(?:(\d{4})년\s*)?(?:접수|신청)\s*마감(?:시각|시간)?(?:은|는|:)?\s*(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)?\s*(\d{1,2})(?:시(?:\s*(\d{1,2})분)?|:(\d{2}))(?![\d:])/g;
  const matches = Array.from(method.matchAll(pattern));
  if (matches.length !== 1 || /연장|변경 전|마감 취소/.test(method)) return null;
  const suffix = method.slice((matches[0].index ?? 0) + matches[0][0].length);
  if (!/^\s*(?:$|[.,。)]|이며|입니다|까지|에 마감)/.test(suffix)) return null;
  const [, before, after, m, d, period, h, minutes, clock] = matches[0];
  if ((before && +before !== year) || (after && +after !== year) || +m !== month || +d !== date) return null;
  const minute = Number(minutes ?? clock ?? 0);
  if (minute > 59 || +h > 23 || (period && (+h < 1 || +h > 12))) return null;
  const hour = period ? +h % 12 + (period === "오후" ? 12 : 0) : +h;
  return day - KOREA + (hour * 60 + minute) * 60_000;
}

// 시각이 없는 공고는 한국 시간으로 마감일이 끝날 때까지 유지한다.
export function applicationStatus(end: string | null, closesAt: number | null, now = Date.now()) {
  const day = end && /^\d{4}-\d{2}-\d{2}$/.test(end) ? Date.parse(end) : NaN;
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== end) {
    return { dday: null, isClosed: false };
  }
  const isClosed = now >= (closesAt ?? day + DAY - KOREA);
  return { isClosed, dday: isClosed ? null : day / DAY - Math.floor((now + KOREA) / DAY) };
}

// 목록에는 신청 안내 원문 대신 판정 결과와 갱신 시점만 전달한다.
export type ProgramDeadline = {
  dday: number | null;
  endDate?: string | null;
  isClosed?: boolean;
  closesAt?: number | null;
};

export function programDeadline(row: { apply_end: string | null; apply_method?: string | null }) {
  const end = row.apply_end;
  const explicit = applicationCloseTime(end, row.apply_method ?? null);
  const status = applicationStatus(end, explicit);
  const closesAt = explicit ?? (end && (status.isClosed || status.dday !== null)
    ? Date.parse(end) + DAY - KOREA : null);
  return { ...status, closesAt, endDate: end };
}

export function koreanDay() {
  return new Date(Date.now() + KOREA).toISOString().slice(0, 10);
}
