import { fetchWithTimeout } from "@/lib/collectors";
import type { ParsedItem } from "./korea-kr-topics";

const base = "https://www.korea.kr/news/policyNewsList.do";
const week = 7 * 24 * 60 * 60 * 1000;

// 목록의 추천 카드와 본문 링크가 섞여 있어 원문 번호와 공식 상세 경로를 함께 확인합니다.
function eligible(item: ParsedItem, now: number) {
  const published = Date.parse(item.publishedAt ?? "");
  if (!Number.isFinite(published) || published > now || published < now - week) return false;
  if (!/^\d{9}$/.test(item.newsId)) return false;
  const url = new URL(item.sourceUrl);
  return url.origin === "https://www.korea.kr" && !url.username && !url.password
    && url.pathname === "/news/policyNewsView.do"
    && url.searchParams.getAll("newsId").length === 1 && url.searchParams.get("newsId") === item.newsId;
}

export async function appendPolicyList(
  items: Map<string, ParsedItem>, parse: (html: string) => ParsedItem[], started: string,
) {
  const now = Date.parse(started);
  const deadline = Date.now() + 30000;
  const stats = { pages: 0, added: 0, duplicates: 0, excluded: 0, failedPages: [] as number[] };
  // 요청을 세 번으로 제한하고 먼저 나온 원문이 항상 선택되도록 순서대로 읽습니다.
  for (const page of [1, 2, 3]) {
    try {
      const response = await fetchWithTimeout(`${base}?pageIndex=${page}`, {
        retries: 0, timeoutMs: 10000, deadline,
        headers: { "User-Agent": "Mozilla/5.0 keepioo-bot (+https://www.keepioo.com)" },
      });
      if (!response.ok) throw new Error("전체 목록 조회 실패");
      const rows = parse(await response.text());
      if (!rows.length) throw new Error("전체 목록에 기사 없음");
      for (const row of rows) {
        if (!eligible(row, now)) { stats.excluded++; continue; }
        const previous = items.get(row.newsId);
        if (previous) {
          stats.duplicates++;
          // 같은 원문의 더 긴 설명만 가져오고 기존 주제와 공유 주소는 유지합니다.
          if (previous.sourceUrl === row.sourceUrl && previous.title === row.title
            && previous.publishedAt === row.publishedAt
            && (previous.body?.length ?? 0) < (row.body?.length ?? 0)) {
            items.set(row.newsId, { ...previous, body: row.body, summary: row.summary });
          }
          continue;
        }
        items.set(row.newsId, row);
        stats.added++;
      }
      stats.pages++;
    } catch {
      stats.failedPages.push(page);
    }
  }
  return stats;
}
