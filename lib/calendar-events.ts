type Program = {
  id: string;
  title: string;
  source?: string;
  duplicate_of_id?: string | null;
  apply_start: string | null;
  apply_end: string | null;
};

// 같은 대표 글·일정 종류·날짜일 때만 합친다. 대표 글에서 빠진 날짜는 기존 주소로 안내한다.
export function calendarEvents(rows: Program[], type: "welfare" | "loan", from: string, to: string) {
  const seen = new Set<string>();
  const ordered = [...rows.filter(r => !r.duplicate_of_id), ...rows.filter(r => r.duplicate_of_id)];
  return ordered.flatMap(row => (["start", "end"] as const).flatMap(kind => {
    const date = kind === "start" ? row.apply_start : row.apply_end;
    if (!date || date < from || date > to) return [];
    const key = [row.duplicate_of_id || row.id, kind, date].join("/");
    if (seen.has(key)) return [];
    seen.add(key);
    return [{
      id: row.id + "-" + kind, programId: row.id, title: row.title,
      source: row.source ?? "", type, kind, date,
    }];
  }));
}
