import { koreanDay, programDeadline } from "@/lib/policy/application-deadline";
import { isRicePeriod } from "@/lib/policy/rice-notice-summary";

// 포천시 공고 807649의 2027년 재신청 기간입니다. 마지막 접수는 11월입니다.
const periods = [
  { start: "2027-03-01", end: "2027-03-31" },
  { start: "2027-06-01", end: "2027-06-30" },
  { start: "2027-09-01", end: "2027-09-30" },
  { start: "2027-11-01", end: "2027-11-30" },
] as const;

const mainId = "f8a186dc-6972-4dd8-bfe6-b6d3f2567acb";
const sourceId = "e460ed21-ec3d-423d-bbdf-5b0335542e24";
const sourceUrl = "https://www.pocheon.go.kr/www/selectBbsNttView.do?bbsNo=5014&nttNo=807649&key=3731&pageUnit=10&pageIndex=1";
type Row = Partial<Record<"source_code" | "source_id" | "source_url" | "duplicate_of_id" |
  "apply_start" | "apply_end" | "serv_id", string | null>>;

// 옛 주소의 연결 검사와 대표 주소의 직접 조회에 같은 원문 확인 기준을 씁니다.
export function isRiceNotice(id: string, row: Row) {
  return id === mainId && !row.duplicate_of_id && row.source_code === "press_l2_confirm" &&
    row.source_id === sourceId && row.source_url === sourceUrl;
}

export function quarterlyPeriods(id: string, row: Row) {
  // 저장된 첫 접수 기간이 달라지면 재검수 전까지 반복 일정을 사용하지 않습니다.
  if (!isRiceNotice(id, row) || row.apply_start !== periods[0].start || row.apply_end !== periods[0].end)
    return null;

  return periodsOn(koreanDay());
}

function periodsOn(today: string) {
  return {
    current: periods.find(period => period.start <= today && today <= period.end) ?? null,
    next: periods.find(period => today < period.start) ?? null,
  };
}

// 기존 주소는 앱 알림과 동일한 연결 조건을 확인한다. 원래 마감일은 수정하지 않는다.
export function quarterlyDisplay(row: Row & { id: string }) {
  const old = row.id === "665d9d95-83fa-4605-9ce5-5a039073f857" &&
    row.duplicate_of_id === mainId && row.source_code === "local-welfare" &&
    row.source_id === "WLF00006804" && (!row.serv_id || row.serv_id === row.source_id) &&
    row.source_url?.startsWith("https://www.bokjiro.go.kr/") &&
    isRicePeriod(row.source_url, row.apply_start ?? null, row.apply_end ?? null);
  const schedule = old ? periodsOn(koreanDay()) : quarterlyPeriods(row.id, row);
  if (!schedule) return null;
  const { current, next } = schedule;
  const period = current ?? next;
  const end = period?.end ?? periods[3].end;
  const label = !period ? "2027년 접수 종료" :
    `${current ? "접수 중" : "다음 접수"} · ${period.start} ~ ${end}`;
  const awaitingQuarter = !current && !!next;
  const deadline = awaitingQuarter
    ? { dday: null, isClosed: false, closesAt: null, endDate: end }
    : programDeadline({ apply_end: end });
  return { label, deadline, awaitingQuarter };
}

// 다른 필터와 중복 제외 조건은 유지하고, 첫 마감 이후 해당 공고만 조회에 포함한다.
export function welfareEndFilter(today: string) {
  const normal = `apply_end.gte.${today},apply_end.is.null`;
  if (today <= periods[0].end || today > periods[3].end) return normal;
  return normal + `,and(id.eq.${mainId},source_code.eq.press_l2_confirm,source_id.eq.${sourceId},` +
    `source_url.eq."${sourceUrl}",apply_start.eq.${periods[0].start},apply_end.eq.${periods[0].end})`;
}
