import type { SupabaseClient } from "@supabase/supabase-js";
import type { CollectedItem } from "./index";
import { financeDuplicates } from "./notice-guard";

type Row = Record<string, unknown>;

const shared = ["title", "target", "eligibility", "description", "apply_method",
  "apply_start", "apply_end", "apply_url", "source_url"];

// 두 끝값이 있는 단순 금리만 비교한다. 숫자로 반올림하지 않고 소수 끝의 0만 뺀다.
function rateRange(value: unknown) {
  if (typeof value !== "string") return null;
  const match = value.match(/^(\d+(?:\.\d+)?) *~ *(\d+(?:\.\d+)?)%$/);
  if (!match) return null;
  return match.slice(1).map(part => part.includes(".") ? part.replace(/0+$/, "").replace(/\.$/, "") : part).join("~");
}

// 본문은 독립된 금리 한 줄만 복원한다. 다른 문구와 새 원자료는 그대로 검수한다.
function preserveRate(item: CollectedItem, saved: Row) {
  if (item.sourceCode !== "fsc" && item.sourceCode !== "kinfa") return item;
  const previous = saved.interest_rate;
  const range = rateRange(previous);
  if (typeof previous !== "string" || !range || range !== rateRange(item.interestRate)) return item;
  const next = { ...item, interestRate: previous };
  if (typeof saved.description !== "string" || !item.description) return next;
  const rateLine = /^금리: (.*)$/gm;
  const before = [...saved.description.matchAll(rateLine)];
  const after = [...item.description.matchAll(rateLine)];
  if (before.length === 1 && after.length === 1 &&
    rateRange(before[0][1]) === range && rateRange(after[0][1]) === range) {
    next.description = item.description.replace(rateLine, before[0][0]);
  }
  return next;
}

// 금융위가 단위를 생략한 경우만 기존 연 단위를 유지한다. 상환 방식에서 가져온 숫자는 제외한다.
function preserveTerm(item: CollectedItem, saved: Row) {
  const term = item.repaymentPeriod;
  if (item.sourceCode !== "fsc" || !term || !/^\d+(?:\.\d+)?(?:~\d+(?:\.\d+)?)?$/.test(term) ||
    (item.rawPayload as Row | undefined)?.maxTotLnTrm !== term || saved.repayment_period !== term + "년") return item;
  const lines = item.description?.split("\n") ?? [];
  const periods = lines.filter(line => line.startsWith("최대 대출기간:"));
  if (periods.length !== 1 || periods[0] !== "최대 대출기간: " + term) return item;
  lines[lines.indexOf(periods[0])] += "년";
  return { ...item, repaymentPeriod: term + "년", description: lines.join("\n") };
}

const funds = "https://www.kinfa.or.kr/financialProduct/smileFinanceFunds.do";
const reviewedLinks = new Map([
  ["13", "https://www.gwsinbo.or.kr/board/board_view.php?view_id=92&board_name=product_end&page=3"],
  ["55", funds], ["57", funds], ["66", funds],
  ["58", "https://mmc.kinfa.or.kr/view/pdt/KFA_PDT_04010000"],
  ["64", "https://www.fsc.go.kr/po010105/76542"],
]);

// 종료 공고와 직접 검수한 미소금융 안내는 원문 내용이 그대로인 경우에만 별도 집계한다.
function unchangedNotice(item: CollectedItem, saved: Row) {
  const id = item.sourceId;
  if (item.sourceCode !== "fsc" || !reviewedLinks.has(id) || saved.source_url !== reviewedLinks.get(id) ||
    saved.apply_url !== null || item.applyUrl || !saved.description || typeof saved.apply_method !== "string") return false;
  const old = saved.raw_payload as Row | undefined;
  const raw = item.rawPayload as Row | undefined;
  if (!old || !raw || String(raw.snq) !== id || raw.ofrInstNm !== item.source || raw.prdExisYn !== "Y" ||
    !raw.finPrdNm || !raw.maxTotLnTrm || saved.repayment_period !== raw.maxTotLnTrm + "년") return false;
  if (id === "13") {
    if (item.source !== "강원신용보증재단" || saved.title !== "[과거 상품] " + item.title ||
      !saved.apply_method.includes("신규 신청할 수 없습니다")) return false;
  } else if (item.source !== "서민금융진흥원" || saved.title !== item.title ||
    !item.title.startsWith("미소금융") || !saved.apply_method.includes("1397")) return false;
  // 숫자, 조건, 필드 추가·삭제는 보류한다. 기준월·파일 작성일과 문자 인코딩만 제외한다.
  const decode = (v: unknown) => typeof v === "string"
    ? v.replaceAll("&#40;", "(").replaceAll("&#41;", ")").replaceAll("&gt;", ">") : v;
  return [...new Set([...Object.keys(old), ...Object.keys(raw)])].every(key =>
    key === "basYm" || key === "fileWrtDt" ||
    (Object.hasOwn(old, key) && Object.hasOwn(raw, key) && decode(old[key]) === decode(raw[key])));
}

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
  let retained = 0;

  async function readSaved(batch: CollectedItem[]) {
    const columns = ["source_id", ...fields];
    if (source === "fsc" && batch.some(item => reviewedLinks.has(item.sourceId))) columns.push("raw_payload");
    const lookup = await db.from(table).select(columns.join(","))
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
    if (saved) {
      if (unchangedNotice(item, saved)) {
        retained++;
        return false;
      }
      const next = preserveTerm(preserveRate(item, saved), saved);
      if (!conflicts(next, saved, toRow(next), fields)) {
        // 묶음 저장과 개별 재시도 모두 검수한 표시로 저장한다.
        if (next !== item) {
          item.interestRate = next.interestRate;
          item.repaymentPeriod = next.repaymentPeriod;
          item.description = next.description;
        }
        return true;
      }
    } else if (!duplicates.has(item.sourceId) && !matched.has(item.sourceUrl ?? "")) return true;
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
    report: () => [held ? `기존 자료 보호 보류 ${held}건` : "", retained ? `기존 안내 유지 ${retained}건` : ""]
      .filter(Boolean).join(" · ") || null,
  };
}
