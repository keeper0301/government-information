// 정책브리핑 목록에서 읽은 기사를 원문 번호별로 묶어 저장 단계에 넘깁니다.
import { fetchWithTimeout } from "@/lib/collectors";
import { cleanDescription } from "@/lib/utils";
import { saveTopicNews } from "./korea-kr-topic-storage";
import { appendPolicyList } from "./korea-kr-policy-list";

type CategoryAxis = "target" | "topic" | "hot";

type Category = {
  id: string;         // korea.kr subPkgId (예: "25000074")
  name: string;       // 사용자 노출 라벨 (예: "영유아·아동·청소년")
  axis: CategoryAxis; // UI 그룹핑용
  keyType: "KW01" | "KW02" | "KW03";
};

// 15개 카테고리 — 사장님 2026-04-24 요청 기준. "안전"·"보이스피싱"·"5극3특"·
// "여행" 은 keepioo 도메인과 어긋나 제외.
export const TOPIC_CATEGORIES: Category[] = [
  // 대상별 (KW01)
  { id: "25000074", name: "영유아·아동·청소년", axis: "target", keyType: "KW01" },
  { id: "25000075", name: "청년·대학생", axis: "target", keyType: "KW01" },
  { id: "25000106", name: "가족·중장년", axis: "target", keyType: "KW01" },
  { id: "25000077", name: "어르신", axis: "target", keyType: "KW01" },
  { id: "25000078", name: "소득 취약계층", axis: "target", keyType: "KW01" },
  { id: "25000120", name: "장애인", axis: "target", keyType: "KW01" },
  // 주제별 (KW02)
  { id: "25000068", name: "일자리", axis: "topic", keyType: "KW02" },
  { id: "25000069", name: "주거", axis: "topic", keyType: "KW02" },
  { id: "25000070", name: "교육·보육", axis: "topic", keyType: "KW02" },
  { id: "25000071", name: "복지", axis: "topic", keyType: "KW02" },
  { id: "25000072", name: "문화", axis: "topic", keyType: "KW02" },
  { id: "25000131", name: "근로자·소상공인·중소기업", axis: "topic", keyType: "KW02" },
  // 핫이슈 (KW03)
  { id: "70020412", name: "문화가 있는 날", axis: "hot", keyType: "KW03" },
  { id: "70023981", name: "소상공인 지원", axis: "hot", keyType: "KW03" },
  { id: "70022018", name: "청년정책", axis: "hot", keyType: "KW03" },
];

// 카테고리명 → slug (URL 용). "청년·대학생" → "youth-college" 식의 영문 slug
// 매핑은 lib/news-topic-slug.ts 에서 관리.

const BASE_URL = "https://www.korea.kr/news/customizedNewsList.do";

export type ParsedItem = {
  newsId: string;
  sourceUrl: string;
  title: string;
  summary: string | null;
  body: string | null;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  ministry: string | null;
};

function absolutizeKoreaUrl(path: string): string {
  return new URL(path.replace(/&amp;/g, "&"), "https://www.korea.kr").href;
}

function parseKoreaDate(text: string | null): string | null {
  if (!text) return null;
  const m = text.match(/(20\d{2})[.\/-](\d{1,2})[.\/-](\d{1,2})/);
  if (!m) return null;
  // 없는 날짜가 다음 달의 정상 기사로 바뀌는 것을 막습니다.
  const day = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day) ? date.toISOString() : null;
}

// HTML 에서 뉴스 카드 리스트 파싱.
//
// 2026-08 운영 확인: korea.kr 키워드 뉴스 목록은 카테고리별로 링크가 다르다.
// KW01/KW02 는 여전히 `/news/customizedNewsView.do`, KW03 일부는 실제 콘텐츠 URL인
// `/news/policyNewsView.do` 또는 `/multi/visualNewsView.do` 를 쓴다.
// 한쪽만 파싱하면 HTML 200 + 카드 0건으로 조용히 실패한다.
export function parseNewsList(html: string): ParsedItem[] {
  const items: ParsedItem[] = [];
  const cardRe =
    /<a[^>]+href=["']([^"']*(?:\/news\/customizedNewsView\.do|\/news\/policyNewsView\.do|\/multi\/visualNewsView\.do)\?newsId=(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = cardRe.exec(html)) !== null) {
    const href = m[1];
    const newsId = m[2];
    const block = m[3];

    // 제목 — <strong>…</strong> 텍스트. 혹시 남아있는 category span 은 제거.
    const strongMatch = block.match(/<strong[^>]*>([\s\S]*?)<\/strong>/);
    if (!strongMatch) continue;
    const titleRaw = strongMatch[1].replace(
      /<span[^>]*class=["'][^"']*category[^"']*["'][^>]*>[^<]*<\/span>/,
      "",
    );
    const title = cleanDescription(titleRaw).trim();

    // 본문 — <span class="lead">…</span> 에는 기사 전문 수준의 긴 텍스트가 들어옴.
    //   body: 전체를 그대로 저장 (상세 페이지 본문용)
    //   summary: 앞 200자 (목록 카드용 — korea-kr.ts 와 동일 규칙)
    const leadMatch = block.match(/<span[^>]*class=["'][^"']*lead[^"']*["'][^>]*>([\s\S]*?)<\/span>/);
    const body = leadMatch ? cleanDescription(leadMatch[1]).trim() : null;
    const summary = body ? body.slice(0, 200) : null;

    // 썸네일 — 카드 내 첫 의미있는 <img> (인기뉴스 순위 아이콘 등 제외)
    const thumbMatch = block.match(/<img[^>]+src=["']([^"']+)["']/);
    const thumb = thumbMatch ? thumbMatch[1].replace(/&amp;/g, "&") : null;
    const thumbnailUrl =
      thumb && /^https?:/i.test(thumb) && !/btn_|icon_|default/i.test(thumb)
        ? thumb
        : null;

    // 출처 — 현재 구조: <span class="source"><span>2026.08.11</span><span>중기부</span></span>
    const sourceOpen = /<span[^>]*class=["'][^"']*source[^"']*["'][^>]*>/i.exec(block);
    const sourceSlice = sourceOpen ? block.slice(sourceOpen.index, sourceOpen.index + 500) : "";
    const sourceParts = [...sourceSlice.matchAll(/<span[^>]*>([\s\S]*?)<\/span>/g)]
      .map((x) => cleanDescription(x[1]).trim())
      .filter(Boolean);
    const publishedAt = parseKoreaDate(sourceParts[0] ?? null);
    const ministry = sourceParts[1] || null;

    if (newsId && title) {
      items.push({
        newsId,
        sourceUrl: absolutizeKoreaUrl(href),
        title,
        summary,
        body,
        thumbnailUrl,
        publishedAt,
        ministry,
      });
    }
  }
  return items;
}

// 단일 카테고리 fetch (페이지 1 기본). Vercel 60초 maxDuration 고려해
// 카테고리당 1페이지(최대 30건) 로 제한 — 매일 cron 누적이면 충분.
async function fetchCategory(cat: Category): Promise<ParsedItem[]> {
  const url = `${BASE_URL}?subPkgId=${cat.id}&keyType=${cat.keyType}&pageIndex=1`;
  const res = await fetchWithTimeout(url, {
    timeoutMs: 20000,
    headers: {
      "User-Agent": "Mozilla/5.0 keepioo-bot (+https://www.keepioo.com)",
      Accept: "text/html,application/xhtml+xml",
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  return parseNewsList(html);
}

export async function collectKoreaKrTopics() {
  const runStartedAt = new Date().toISOString();

  const results = await Promise.allSettled(
    TOPIC_CATEGORIES.map(async (cat) => ({
      cat,
      items: await fetchCategory(cat),
    })),
  );

  // newsId → 이 뉴스가 속한 카테고리명 목록
  const newsIdToTopics = new Map<string, Set<string>>();
  // newsId → 파싱된 뉴스 데이터 (신규 insert 시 필요)
  const newsIdToItem = new Map<string, ParsedItem>();
  const breakdown: Record<string, number> = {};
  let errors = 0;

  for (const r of results) {
    if (r.status !== "fulfilled") {
      errors++;
      continue;
    }
    const { cat, items } = r.value;
    breakdown[cat.name] = items.length;
    for (const it of items) {
      const set = newsIdToTopics.get(it.newsId) ?? new Set();
      set.add(cat.name);
      newsIdToTopics.set(it.newsId, set);
      // 여러 카테고리에서 동일 newsId 가 들어오면 첫 item 유지 (제목·본문 동일)
      if (!newsIdToItem.has(it.newsId)) newsIdToItem.set(it.newsId, it);
    }
  }
  // 먼저 수집한 주제별 기사와 분류를 우선하고 전체 목록에서 빠진 번호만 보충합니다.
  const policyList = await appendPolicyList(newsIdToItem, parseNewsList, runStartedAt);
  const saved = await saveTopicNews(newsIdToItem, newsIdToTopics, runStartedAt, errors, policyList.failedPages);
  return { categories: TOPIC_CATEGORIES.length, breakdown, policyList, ...saved };
}
