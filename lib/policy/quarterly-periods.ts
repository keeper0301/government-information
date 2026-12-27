// 포천시 공고 807649의 2027년 재신청 기간입니다. 마지막 접수는 11월입니다.
const periods = [
  { start: "2027-03-01", end: "2027-03-31" },
  { start: "2027-06-01", end: "2027-06-30" },
  { start: "2027-09-01", end: "2027-09-30" },
  { start: "2027-11-01", end: "2027-11-30" },
] as const;

type Row = Record<string, string | null>;

// 옛 주소의 연결 검사와 대표 주소의 직접 조회에 같은 원문 확인 기준을 씁니다.
export function isRiceNotice(id: string, row: Row) {
  return id === "f8a186dc-6972-4dd8-bfe6-b6d3f2567acb" && !row.duplicate_of_id &&
    row.source_code === "press_l2_confirm" && row.source_id === "e460ed21-ec3d-423d-bbdf-5b0335542e24" &&
    row.source_url === "https://www.pocheon.go.kr/www/selectBbsNttView.do?bbsNo=5014&nttNo=807649&key=3731&pageUnit=10&pageIndex=1";
}

export function quarterlyPeriods(id: string, row: Row) {
  // 저장된 첫 접수 기간이 달라지면 재검수 전까지 반복 일정을 사용하지 않습니다.
  if (!isRiceNotice(id, row) || row.apply_start !== periods[0].start || row.apply_end !== periods[0].end)
    return null;

  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  return {
    current: periods.find(period => period.start <= today && today <= period.end) ?? null,
    next: periods.find(period => today < period.start) ?? null,
  };
}
