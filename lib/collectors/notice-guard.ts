import type { SupabaseClient } from "@supabase/supabase-js";
import type { CollectedItem } from "./index";
import { stripHtmlTags } from "@/lib/utils";

// 다른 수집처에 동일한 번호·제공처·상품명이 있는 신규 건만 보류한다.
// 금액이나 조건이 달라도 두 자료를 합치거나 기존 공고를 수정하지 않는다.
export async function financeDuplicates(db: SupabaseClient, source: string, items: CollectedItem[]) {
  const held = new Set<string>();
  const candidates = items.filter(item => /^\d+$/.test(item.sourceId) && item.source?.trim() && item.title.trim());
  if (!candidates.length) return held;
  const other = source === "kinfa" ? "fsc" : "kinfa";
  // 편집된 표시 제목은 유지하고 상대 기관 원자료에서 상품명 한 칸만 추가로 확인한다.
  const fields = other === "fsc"
    ? "source_id,title,source,original_title:raw_payload->>finPrdNm"
    : "source_id,title,source,original_title:raw_payload->>title";
  const {data,error} = await db.from("loan_programs").select(fields)
    .eq("source_code", other).in("source_id", candidates.map(item => item.sourceId));
  if (error || !Array.isArray(data)) throw new Error("금융상품 중복 확인 실패");
  for (const item of candidates) {
    const title = stripHtmlTags(item.title).trim();
    const agency = item.source.trim();
    if (data.some(row => {
      if (row.source_id !== item.sourceId || row.source?.trim() !== agency || !row.title) return false;
      const original = typeof row.original_title === "string" ? stripHtmlTags(row.original_title).trim() : "";
      if (original && (title === original || (source === "fsc" && title === original + " (" + agency + ")"))) return true;
      const existing = stripHtmlTags(row.title).trim();
      const [plain, full] = source === "kinfa" ? [title, existing] : [existing, title];
      return !!plain && (plain === full || full === plain + " (" + agency + ")");
    })) held.add(item.sourceId);
  }
  return held;
}

// 원본 번호와 연결은 그대로 두고, 새 공고가 확실히 겹칠 때만 저장을 건너뛴다.
export function noticeGuard(db: SupabaseClient, source: string) {
  if (!["employment", "bizinfo", "smes", "kstartup"].includes(source)) return null;
  const seen = new Set<string>();
  return async (items: CollectedItem[]) => {
    const ready: CollectedItem[] = [];
    for (const table of ["loan", "welfare"] as const) {
      const candidates = items.filter(item => item.table === table);
      const store = table === "loan" ? "loan_programs" : "welfare_programs";
      // 긴 한글 제목 때문에 조회 주소가 지나치게 길어지지 않도록 묶음을 제한한다.
      for (let i = 0; i < candidates.length; i += 12) {
        const batch = candidates.slice(i, i + 12);
        const fields = "source_code,source_id,title,source,region,apply_start,apply_end";
        const {data, error} = await db.from(store).select(fields)
          .in("title", batch.map(item => stripHtmlTags(item.title).slice(0, 200)));
        if (error || !data) throw new Error("공고 중복 확인 실패");
        for (const item of batch) {
          const key = JSON.stringify([table, item.sourceCode, item.sourceId]);
          if (seen.has(key)) continue;
          seen.add(key);
          const title = stripHtmlTags(item.title).slice(0, 200);
          const sameNumber = data.some(row => row.source_code === item.sourceCode && row.source_id === item.sourceId);
          if (sameNumber && source === "employment") continue;
          const duplicate = !sameNumber && data.some(row =>
            row.source_code !== item.sourceCode && row.title === title &&
            !!item.applyEnd && row.apply_end === item.applyEnd &&
            (row.apply_start ?? null) === (item.applyStart ?? null) &&
            !!item.region && row.region === item.region && row.source === item.source);
          if (!duplicate) ready.push(item);
        }
      }
    }
    return ready;
  };
}
