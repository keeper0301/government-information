import type { SupabaseClient } from "@supabase/supabase-js";
import type { CollectedItem } from "./index";
import { financeDuplicates } from "./notice-guard";

type Row = Record<string, unknown>;

const shared = ["title", "target", "eligibility", "description", "apply_method",
  "apply_start", "apply_end", "apply_url", "source_url"];

// 실제 저장될 값으로 비교한다. 비어 있던 값은 보완할 수 있지만 기존 조건은 자동 교체하지 않는다.
function conflicts(item: CollectedItem, saved: Row, next: Row, fields: string[]) {
  return fields.some(field => {
    // 중기부 목록에서 빠진 상세 항목은 저장 대상에도 없으므로 기존 값이 유지된다.
    if (!Object.hasOwn(next, field)) return false;
    const previous = String(saved[field] ?? "").trim();
    const incoming = String(next[field] ?? "").trim();
    if (!previous || previous === incoming) return false;

    // 과거에 담당 부서를 지원 대상으로 잘못 저장한 경우에만 기존 교정을 허용한다.
    if (item.sourceCode === "mss" && field === "target" && incoming) {
      const raw = item.rawPayload as {writerPosition?: string} | undefined;
      if (previous === raw?.writerPosition) return false;
    }
    return true;
  });
}

export function reviewedFields(db: SupabaseClient, source: string, toRow: (item: CollectedItem) => Row) {
  if (!["bokjiro", "mss", "fsc", "kinfa"].includes(source)) return null;
  const welfare = source === "bokjiro";
  const fields = shared.concat(welfare ? ["benefits"] : ["loan_amount", "interest_rate", "repayment_period"]);
  const table = welfare ? "welfare_programs" : "loan_programs";
  const seen = new Set<string>();
  let held = 0;

  async function readSaved(batch: CollectedItem[]) {
    const lookup = await db.from(table).select(["source_id", ...fields].join(","))
      .eq("source_code", source).in("source_id", batch.map(item => item.sourceId));
    if (lookup.error || !Array.isArray(lookup.data)) throw new Error("기존 자료 조회 실패");
    const existing = new Map((lookup.data as unknown as Row[]).map(row => [row.source_id, row]));
    const matched = new Set<string>();
    // 옛 중기부 공고에는 수집 번호가 없는 경우가 있다. 대표 공고가 없을 때만
    // 게시판과 글 번호가 명시된 공식 상세 주소를 대조한다. 기관 첫 화면은 제외한다.
    if (source === "mss") {
      const urls = batch.filter(item => !existing.has(item.sourceId))
        .map(item => item.sourceUrl).filter((url): url is string =>
          !!url && /^https:\/\/www\.mss\.go\.kr\/site\/smba\/ex\/bbs\/View\.do\?cbIdx=310&bcIdx=\d+$/.test(url));
      if (urls.length) {
        const links = await db.from(table).select("source_url").eq("source_code", source).in("source_url", urls);
        if (links.error || !Array.isArray(links.data)) throw new Error("기존 공고 주소 조회 실패");
        for (const row of links.data) matched.add(row.source_url);
      }
    }
    const duplicates = source === "fsc" || source === "kinfa"
      ? await financeDuplicates(db, source, batch.filter(item => !existing.has(item.sourceId)))
      : new Set<string>();
    return { existing, matched, duplicates };
  }

  function keep(item: CollectedItem, {existing, matched, duplicates}: Awaited<ReturnType<typeof readSaved>>) {
    const saved = existing.get(item.sourceId);
    if (saved ? !conflicts(item, saved, toRow(item), fields) :
      !duplicates.has(item.sourceId) && !matched.has(item.sourceUrl ?? "")) return true;
    held++;
    return false;
  }

  return {
    // 처음 검사를 통과한 항목에 한해서만 개별 저장 직전의 검수 내용을 다시 읽는다.
    async canRetry(item: CollectedItem) {
      return keep(item, await readSaved([item]));
    },
    async review(items: CollectedItem[]) {
      const ready: CollectedItem[] = [];
      // 묶음 저장이 실패해 개별 저장으로 넘어가더라도 같은 번호를 두 번 쓰지 않는다.
      const repeated = new Set<string>();
      for (const {sourceId} of items) {
        if (seen.has(sourceId)) repeated.add(sourceId);
        seen.add(sourceId);
      }
      const candidates = items.filter(item => item.sourceCode === source &&
        item.table === (welfare ? "welfare" : "loan") && item.sourceId.trim() && !repeated.has(item.sourceId));
      held += items.length - candidates.length;
      // 주소 길이를 제한하고 기관별 원본 번호만 대조한다. 같은 제목의 다른 공고는 합치지 않는다.
      for (let i = 0; i < candidates.length; i += 50) {
        const batch = candidates.slice(i, i + 50);
        const checked = await readSaved(batch);
        for (const item of batch) {
          if (keep(item, checked)) ready.push(item);
        }
      }
      return ready;
    },
    report: () => held ? `기존 자료 보호 보류 ${held}건` : null,
  };
}
