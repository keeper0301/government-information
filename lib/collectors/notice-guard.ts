import type { SupabaseClient } from "@supabase/supabase-js";
import type { CollectedItem } from "./index";
import { stripHtmlTags } from "@/lib/utils";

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
