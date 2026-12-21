import { expectedArea, titleVariants } from "./local-welfare-jurisdiction";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CollectedItem } from "./index";
import { checkDetail, officialUrl, readOfficial, validLink } from "./local-welfare-source";

type Saved = {
  source_id: string | null; serv_id: string | null; title: string;
  source_url: string | null; apply_url: string | null; region: string;
  duplicate_of_id: string | null; is_hidden: boolean;
  description: string | null; detailed_content: string | null;
  benefits: string | null; apply_method: string | null; eligibility: string | null;
  selection_criteria: string | null; required_documents: string | null;
  age_tags: string[]; region_tags: string[]; occupation_tags: string[];
  household_tags: string[]; benefit_tags: string[];
  apply_start: string | null; apply_end: string | null;
};
const fields = "source_id,serv_id,title,source_url,apply_url,region,duplicate_of_id,is_hidden,description,detailed_content,benefits,apply_method,eligibility,selection_criteria,required_documents,apply_start,apply_end,age_tags,region_tags,occupation_tags,household_tags,benefit_tags";
const norm = (s?: string | null) => (s || "").replace(/\s/g, "");
const key = (row: Saved) => row.serv_id || row.source_id;

// 검사에 실패한 묶음은 일반 저장이나 개별 재시도로 우회하지 않는다.
async function lookup(db: SupabaseClient, field: string, values: string[]) {
  const { data, error } = await db.from("welfare_programs").select(fields)
    .eq("source_code", "local-welfare").in(field, values);
  if (error || !data) throw new Error("복지로 사업 번호 대조 실패");
  return data as Saved[];
}

function conflict(item: CollectedItem, rows: Saved[]) {
  if (!validLink(item.sourceId, item.sourceUrl) ||
      (item.applyUrl && !validLink(item.sourceId, item.applyUrl))) return "연결 주소";
  if (!item.region || /(?:^전국$|-$)/.test(item.region)) return "관할 누락";
  for (const row of rows) {
    if (row.serv_id && row.source_id && row.serv_id !== row.source_id) return "기존 번호 충돌";
    if (norm(row.title) !== norm(item.title)) return "사업명 또는 관할";
    if (row.region && norm(row.region) !== norm(item.region) &&
        !(item.region.startsWith(row.region + " ") && item.title.endsWith("(" + item.region + ")")))
      return "지역 변경";
    if (row.source_url && !validLink(item.sourceId, row.source_url)) return "교정된 원문";
    if (row.apply_url && !validLink(item.sourceId, row.apply_url)) return "교정된 신청 주소";
  }
  return null;
}

export function localReview(db: SupabaseClient) {
  const reasons = new Map<string, number>();
  const seen = new Map<string, string>();
  // 앞 묶음의 기존 글 재확인 때문에 뒤 묶음의 신규 원문을 놓치지 않는다.
  let freshMs = 60000;
  let existingMs = 45000;
  function hold(item: CollectedItem, reason: string) {
    reasons.set(reason, (reasons.get(reason) || 0) + 1);
    if (reasons.get(reason) === 1) console.warn("[복지로 검수]", item.sourceId, reason);
  }

  async function review(items: CollectedItem[]) {
    const ids = items.map(item => item.sourceId);
    const [legacy, current] = await Promise.all([
      lookup(db, "serv_id", ids), lookup(db, "source_id", ids),
    ]);
    const saved = [...legacy, ...current];
    const fresh = items.filter(item => !saved.some(row => key(row) === item.sourceId));
    const newTitles = fresh.flatMap(titleVariants);
    // 긴 한글 주소가 조회 한도를 넘지 않도록 나눈다.
    const related: Saved[] = [];
    for (let i = 0; i < newTitles.length; i += 15)
      related.push(...await lookup(db, "title", newTitles.slice(i, i + 15)));

    // 같은 원문을 가리키는 기존 글은 행정구역 이름이 바뀌어도 보존한다.
    const linked = new Set<string>();
    for (let i = 0; i < fresh.length; i += 25) {
      const urls = fresh.slice(i, i + 25).map(item => officialUrl(item.sourceId));
      for (const row of await lookup(db, "source_url", urls))
        if (row.source_url) linked.add(row.source_url);
    }
    const ready: CollectedItem[] = [];
    const pending: Array<() => Promise<void>> = [];
    const tasks: Array<() => Promise<void>> = [];
    for (const item of items) {
      const rows = saved.filter(row => row.serv_id === item.sourceId || row.source_id === item.sourceId);
      const area = expectedArea(item);
      const scoped = area && area !== item.region ? { ...item, region: area,
        regionTags: [area.startsWith("광주") ? "광주" : "전남"] } : item;
      const reason = conflict(scoped, rows);
      if (reason) { hold(item, reason); continue; }
      if (!rows.length && linked.has(officialUrl(item.sourceId))) {
        hold(item, "기존 원문 연결");
        continue;
      }
      if (item.sourceId === "WLF00006719") {
        hold(item, "정읍시 기존 육아용품 사업과 지급 기준 확인");
        continue;
      }
      const name = norm(item.title);
      const scope = norm(scoped.region);
      const scopedName = scope + "|" + name;
      const prior = seen.get(scopedName);
      seen.set(scopedName, item.sourceId);
      if ((prior && prior !== item.sourceId) ||
          related.some(row => norm(row.title) === name && key(row) !== item.sourceId &&
            (!row.region || norm(row.region) === scope || scoped.region?.startsWith(row.region + " ") ||
              row.region.startsWith(scoped.region + " ")))) {
        hold(item, "같은 사업의 다른 번호");
        continue;
      }

      // 기존 본문이 있는 정책은 공식 목록의 짧은 분류 문구로 대체하지 않는다.
      const protectedRow = rows.some(row => row.serv_id || row.duplicate_of_id || row.is_hidden ||
        row.detailed_content || row.selection_criteria || row.required_documents || row.eligibility ||
        row.apply_start || row.apply_end || !row.source_url ||
        (row.benefits && row.benefits !== item.benefits) ||
        (row.apply_method && row.apply_method !== item.applyMethod));
      // 모든 기존 본문을 먼저 자체 대조한다. 원문 재조회는 매일 다른 번호를 뽑는다.
      const mismatch = rows.map(row => checkDetail(row.detailed_content || "", {
        wlfareInfoId: item.sourceId, wlfareInfoNm: item.title, wlfareInfoReldBztpCd: "02",
        wlfareSprtBnftCn: row.benefits || "", aplyMtdDc: row.apply_method || "",
      })).find(Boolean);
      if (mismatch) { hold(item, mismatch); continue; }
      if (protectedRow && Number(item.sourceId.slice(-5)) % 30 !== Math.floor(Date.now() / 86400000) % 30)
        continue;
      const priorRow = rows[0];
      const merge = (a?: string[], b?: string[]) => [...new Set([...(a || []), ...(b || [])])];
      const url = officialUrl(item.sourceId);
      const verified = { ...scoped, sourceUrl: url, applyUrl: url,
        ageTags: merge(item.ageTags, priorRow?.age_tags), regionTags: merge(scoped.regionTags, priorRow?.region_tags),
        occupationTags: merge(item.occupationTags, priorRow?.occupation_tags),
        householdTags: merge(item.householdTags, priorRow?.household_tags),
        benefitTags: merge(item.benefitTags, priorRow?.benefit_tags) };
      const needsReview = !!area || protectedRow || !rows.length || rows.some(row =>
        row.detailed_content || row.description !== item.description || row.benefits !== item.benefits ||
        row.apply_method !== item.applyMethod);
      if (!needsReview) {
        if (!protectedRow) ready.push(verified);
        continue;
      }
      (rows.length ? pending : tasks).push(async () => {
        try {
          const source = await readOfficial(item);
          for (const row of rows) {
            const detail = [row.detailed_content, row.description, row.benefits, row.apply_method,
              row.selection_criteria, row.eligibility].join(" ");
            const problem = checkDetail(detail, source);
            if (problem) { hold(item, problem); return; }
          }
          const problem = checkDetail([item.description, item.benefits, item.applyMethod].join(" "), source);
          if (problem) { hold(item, problem); return; }
          if (!protectedRow) ready.push(verified);
        } catch (error) {
          hold(item, error instanceof Error && /^[가-힣 ]+$/.test(error.message) ? error.message : "원문 조회 실패");
        }
      });
    }
    async function runChecks(queue: typeof tasks, budgetMs: number) {
      const start = Date.now();
      for (let i = 0; i < queue.length; i += 3) {
        if (Date.now() - start >= budgetMs) {
          reasons.set("다음 수집 재검사", (reasons.get("다음 수집 재검사") || 0) + queue.length - i);
          break;
        }
        await Promise.all(queue.slice(i, i + 3).map(run => run()));
      }
      return budgetMs - (Date.now() - start);
    }
    freshMs = await runChecks(tasks, freshMs);
    existingMs = await runChecks(pending, existingMs);
    return ready;
  }
  return { review, report: () => [...reasons].map(([reason, count]) => reason + " " + count + "건").join(", ") };
}
