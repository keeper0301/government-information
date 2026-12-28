import { createAdminClient } from "@/lib/supabase/admin";
import { extractNewsKeywords } from "@/lib/news-keywords";
import { extractBenefitTags } from "@/lib/tags/taxonomy";
import { computeDedupeHash, hasJaccardMatch, NEWS_DEDUPE_WINDOW_DAYS } from "@/lib/news-dedupe";
import type { ParsedItem } from "./korea-kr-topics";

function deterministicSlug(title: string, sourceId: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);
  return `${base}-${sourceId}`.slice(0, 120);
}

// 기존 기사와 중복 비교용 자료를 읽지 못한 경우 새 기사로 간주하지 않습니다.
export async function saveTopicNews(
  items: Map<string, ParsedItem>, topics: Map<string, Set<string>>, started: string, categoryErrors: number,
  failedPages: number[],
) {
  const db = createAdminClient();
  const ids = [...items.keys()];
  const result = {
    fetched: ids.length, inserted: 0, updated: 0, unchanged: 0,
    skippedDup: 0, skippedBatchDup: 0, skippedConflict: 0,
    categoryErrors, storageErrors: 0, errors: categoryErrors + failedPages.length, issues: [] as string[],
  };
  // 원시 오류에는 인증 정보나 기사 내용이 포함될 수 있어 실패한 단계만 기록합니다.
  function fail(stage: string, count = 1) {
    result.storageErrors += count;
    result.errors += count;
    result.issues.push(stage);
  }
  if (categoryErrors) result.issues.push(`topic category errors=${categoryErrors}`);
  if (failedPages.length) result.issues.push(`정책뉴스 전체 목록 조회 실패: ${failedPages.join(", ")}쪽`);
  if (!ids.length && !categoryErrors) {
    // 전체가 비었을 때 기존 점검 도구가 사용하는 오류 이름을 유지합니다.
    result.issues = ["parsed_zero_items"];
    if (!failedPages.length) result.errors++;
  }

  async function save() {
    const { data: existing, error, count } = await db.from("news_posts")
      .select("id, source_id, topic_categories", { count: "exact" }).in("source_id", ids);
    if (error || !existing || (count != null && count !== existing.length)) return fail("기존 기사 조회 실패");
    const known = new Set(existing.map(row => row.source_id));

    // 수정 대상이 사라지거나 요청이 거부되면 갱신 건수에 포함하지 않습니다.
    const updates = await Promise.allSettled(existing.map(async row => {
      const before: string[] = Array.isArray(row.topic_categories) ? row.topic_categories : [];
      const incoming = topics.get(row.source_id);
      if (!incoming) { result.unchanged++; return true; }
      const merged = [...new Set([...before, ...incoming])].sort();
      if (merged.length === before.length && merged.every(name => before.includes(name))) {
        result.unchanged++;
        return true;
      }
      const reply = await db.from("news_posts").update({ topic_categories: merged }).eq("id", row.id).select("id");
      if (reply.error || reply.data?.length !== 1) return false;
      result.updated++;
      return true;
    }));
    const failed = updates.filter(reply => reply.status === "rejected" || !reply.value).length;
    if (failed) fail(`주제 갱신 실패 ${failed}건`, failed);

    const fresh = ids.filter(id => !known.has(id));
    if (!fresh.length) return;
    // 공용 조회는 실패해도 빈 목록을 반환하므로 여기서는 같은 범위를 오류까지 확인합니다.
    const since = new Date(Date.now() - NEWS_DEDUPE_WINDOW_DAYS * 86400000).toISOString();
    const hashes: string[] = [];
    const limit = 5000;
    let expected: number | undefined;
    // 같은 시각의 기사도 순서가 바뀌지 않게 번호로 정렬합니다. 서버가 줄인 응답만 이어 읽습니다.
    do {
      const recent = await db.from("news_posts").select("dedupe_hash", { count: "exact" })
        .gte("published_at", since).not("dedupe_hash", "is", null)
        .order("published_at", { ascending: false }).order("id").range(hashes.length, limit - 1);
      if (recent.error || !recent.data || recent.count == null) return fail("중복 비교 자료 조회 실패");
      const total = Math.min(limit, recent.count);
      expected ??= total;
      if (total !== expected || (total > 0 && !recent.data.length) || hashes.length + recent.data.length > total)
        return fail("중복 비교 자료 건수 불일치");
      for (const row of recent.data) hashes.push(row.dedupe_hash);
    } while (hashes.length < expected);
    const seen = new Set<string>();
    const nowIso = new Date().toISOString();
    const payload = [];
    for (const id of fresh) {
      const item = items.get(id)!;
      const hash = computeDedupeHash(item.title);
      if (hash && seen.has(hash)) { result.skippedBatchDup++; continue; }
      if (hash && hasJaccardMatch(hash, hashes)) { result.skippedDup++; continue; }
      seen.add(hash);
      const textBlob = [item.title, item.body ?? ""].join(" ");
      payload.push({
        source_code: "korea-kr-topics", source_id: id, source_url: item.sourceUrl,
        category: "news", ministry: item.ministry, title: item.title, summary: item.summary,
        body: item.body, thumbnail_url: item.thumbnailUrl, slug: deterministicSlug(item.title, id),
        benefit_tags: extractBenefitTags(textBlob), keywords: extractNewsKeywords([item.title, item.body ?? ""]),
        topic_categories: [...(topics.get(id) ?? [])].sort(),
        published_at: item.publishedAt ?? nowIso, updated_at: nowIso, dedupe_hash: hash,
      });
    }
    if (!payload.length) return;
    const reply = await db.from("news_posts")
      .upsert(payload, { onConflict: "slug", ignoreDuplicates: true }).select("id");
    if (reply.error || !reply.data) return fail("신규 기사 저장 실패");
    result.inserted = reply.data.length;
    result.skippedConflict = payload.length - result.inserted;
  }

  if (ids.length) {
    try { await save(); } catch { fail("기사 조회 또는 저장 중 예외"); }
  }
  // 상태 점검은 새 글이 없는 날에도 정상 조회를 구분해야 하므로 기존 조회 건수를 유지합니다.
  try {
    const log = await db.from("source_fetch_log").upsert({
      source_code: "korea-kr-topics", last_fetched_at: started, last_source_id: ids[0] ?? null,
      last_published_at: null, last_collected_count: result.fetched,
      last_error: result.issues.join(" / ") || null, updated_at: started,
    }, { onConflict: "source_code" });
    if (log.error) fail("수집 기록 저장 실패");
  } catch { fail("수집 기록 저장 실패"); }
  return result;
}
