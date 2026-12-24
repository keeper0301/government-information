// ============================================================
// Instagram policy topic dedupe — skip rewritten / already-posted topics
// ============================================================
// Cron used to key only on blog_posts.instagram_published_at IS NULL, so a
// rewritten article about the same benefit could be posted again. This module
// compares a candidate's title, slug, body, and card-news plan text against
// recently published blog posts and live @keepioo_official captions.
// Graph lookup is fail-safe: if the API errors, DB history still applies.
// ============================================================

import type { SupabaseClient } from "@supabase/supabase-js";
import { DISTRICTS_BY_PROVINCE, PROVINCES, PROVINCE_SHORT_TO_FULL } from "@/lib/regions";
import { buildCardnewsPlan } from "@/lib/instagram/cardnews-plan";

const GRAPH = "https://graph.instagram.com/v23.0";

export const INSTAGRAM_TOPIC_HISTORY_POST_LIMIT = 150;
export const INSTAGRAM_TOPIC_LIVE_MEDIA_LIMIT = 50;
export const INSTAGRAM_TOPIC_JACCARD_THRESHOLD = 0.55;

const YEAR_RE = /20(?:2[5-9]|3[0-9])\s*년?/g;
const NON_TOKEN_RE = /[^0-9a-z가-힣]+/gi;

const STOPWORDS = new Set([
  "지원",
  "지원금",
  "신청",
  "안내",
  "혜택",
  "방법",
  "모집",
  "참여",
  "대상",
  "최대",
  "만원",
  "억원",
  "사업",
  "정책",
  "제도",
  "브리핑",
  "저장",
  "공유",
  "사장님",
  "중소기업",
  "소상공인",
  "공식",
  "확인",
  "정리",
  "카드뉴스",
  "댓글",
  "팔로우",
  "프로필",
  "링크",
  "원문",
  "올해",
  "내년",
  "이번",
  "관련",
  "위한",
  "통해",
  "대한",
  "있는",
  "하는",
  "되는",
  "부터",
  "까지",
  "에서",
  "으로",
  "에게",
  "한다",
  "합니다",
  "하세요",
  "주세요",
  "keepioo",
  "official",
  "blog",
  "https",
  "http",
  "www",
  "com",
]);

const UNIQUE_POLICY_NAMES = [
  "청년내일저축계좌",
  "신사업창업사관학교",
  "상가임대차보호법",
  "고향사랑기부제",
  "고향사랑기부",
  "문화누리카드",
  "에너지바우처",
  "자동차세연납",
  "희망리턴패키지",
  "국민취업지원제도",
  "국민취업지원",
  "첫만남이용권",
  "버팀목전세자금",
  "디딤돌대출",
  "근로장려금",
  "자녀장려금",
  "부모급여",
  "아동수당",
  "기초연금",
  "청년월세",
  "간이과세자",
  "실업급여",
  "노란우산",
  "햇살론",
  "두바이whx",
  "bixpo",
  "whx",
].sort((a, b) => b.length - a.length);

const UNIQUE_POLICY_CANONICAL: Record<string, string> = {
  고향사랑기부제: "고향사랑기부",
  국민취업지원제도: "국민취업지원",
  두바이whx: "whx",
};

const AMBIGUOUS_DISTRICTS = new Set(["중구", "서구", "동구", "남구", "북구", "강서구", "고성군"]);

export type InstagramTopicSource = "blog_post" | "instagram_media";

export type InstagramTopicRecord = {
  source: InstagramTopicSource;
  id: string;
  title: string;
  slug?: string | null;
  text: string;
};

export type InstagramTopicCandidate = {
  id?: string;
  slug: string;
  title: string;
  content?: string | null;
  meta_description?: string | null;
  category?: string | null;
  tags?: string[] | null;
};

export type InstagramTopicFeatures = {
  regions: string[];
  uniqueNames: string[];
  tokens: string[];
  compactCore: string;
  compactTitle: string;
};

export type InstagramTopicDuplicateMatch = {
  duplicate: true;
  reason: "normalized_title" | "token_jaccard" | "unique_policy_name";
  matchedId: string;
  matchedTitle: string;
  matchedSource: InstagramTopicSource;
  similarity: number;
  overlappingTokens: string[];
};

export type InstagramTopicDedupeResult =
  | { duplicate: false }
  | InstagramTopicDuplicateMatch;

export type InstagramTopicHistory = {
  records: InstagramTopicRecord[];
  liveLookup: "ok" | "skipped" | "failed";
};

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort((a, b) => b.length - a.length || a.localeCompare(b));
}

function buildRegionNames(): string[] {
  const names = new Set<string>();
  for (const province of PROVINCES) {
    names.add(province.name);
  }
  for (const [shortName, fullName] of Object.entries(PROVINCE_SHORT_TO_FULL)) {
    names.add(shortName);
    names.add(fullName);
  }
  names.add("전남광주통합특별시");
  for (const districts of Object.values(DISTRICTS_BY_PROVINCE)) {
    for (const district of districts) {
      names.add(district);
      if (district.endsWith("시") || district.endsWith("군") || district.endsWith("구")) {
        names.add(district.slice(0, -1));
      }
    }
  }
  return uniqueSorted(names).filter((name) => name.length >= 2);
}

const REGION_NAMES = buildRegionNames();

function normalizeRegion(name: string): string {
  if (PROVINCE_SHORT_TO_FULL[name]) return PROVINCE_SHORT_TO_FULL[name];
  if (name.endsWith("특별시") || name.endsWith("광역시") || name.endsWith("특별자치시") || name.endsWith("특별자치도") || name.endsWith("도")) {
    return name;
  }
  if (name.endsWith("시") || name.endsWith("군") || name.endsWith("구")) return name;
  const withSi = `${name}시`;
  const withGun = `${name}군`;
  const withGu = `${name}구`;
  if (REGION_NAMES.includes(withSi)) return withSi;
  if (REGION_NAMES.includes(withGun)) return withGun;
  if (REGION_NAMES.includes(withGu) && !AMBIGUOUS_DISTRICTS.has(withGu)) return withGu;
  return name;
}

export function normalizeInstagramTopicText(value: string): string {
  return value
    .toLowerCase()
    .replace(YEAR_RE, " ")
    .replace(NON_TOKEN_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactText(value: string): string {
  return normalizeInstagramTopicText(value).replace(/\s+/g, "");
}

function stripStopwordsFromCompact(compact: string): string {
  let next = compact;
  const stopwords = [...STOPWORDS].sort((a, b) => b.length - a.length);
  for (const word of stopwords) {
    if (word.length < 2) continue;
    next = next.split(word).join("");
  }
  return next.replace(YEAR_RE, "");
}

function findLongestMatches(compact: string, dictionary: string[]): string[] {
  const hits: string[] = [];
  let remaining = compact;
  for (const entry of dictionary) {
    const needle = entry.toLowerCase();
    if (needle.length < 2) continue;
    if (remaining.includes(needle)) {
      hits.push(needle);
      remaining = remaining.split(needle).join(" ");
    }
  }
  return hits;
}

function extractRegions(compact: string): string[] {
  const rawHits = findLongestMatches(compact, REGION_NAMES);
  const hasProvince = rawHits.some((hit) =>
    Object.keys(PROVINCE_SHORT_TO_FULL).includes(hit) ||
    Object.values(PROVINCE_SHORT_TO_FULL).includes(hit) ||
    PROVINCES.some((province) => province.name === hit),
  );
  return uniqueSorted(
    rawHits
      .filter((hit) => hasProvince || !AMBIGUOUS_DISTRICTS.has(hit))
      .map(normalizeRegion),
  );
}

function tokenizeTopic(text: string, regions: string[], uniqueNames: string[]): string[] {
  const normalized = normalizeInstagramTopicText(text);
  const tokens = new Set<string>();
  for (const part of normalized.split(" ")) {
    if (!part || STOPWORDS.has(part) || /^\d+$/.test(part) || part.length < 2) continue;
    if (/^20(?:2[5-9]|3[0-9])$/.test(part)) continue;
    tokens.add(part);
  }
  for (const region of regions) tokens.add(region);
  for (const name of uniqueNames) tokens.add(name);
  return [...tokens].filter((token) => !STOPWORDS.has(token));
}

export function extractInstagramTopicFeatures(text: string, title = text): InstagramTopicFeatures {
  const compact = compactText(text);
  const compactTitle = stripStopwordsFromCompact(compactText(title));
  const uniqueNames = uniqueSorted(
    findLongestMatches(compact, UNIQUE_POLICY_NAMES).map(
      (name) => UNIQUE_POLICY_CANONICAL[name] ?? name,
    ),
  );
  const regions = extractRegions(compact);
  const tokens = tokenizeTopic(title, regions, uniqueNames).map((token) =>
    regions.includes(normalizeRegion(token)) ? normalizeRegion(token) : token,
  );
  const uniqueTokens = [...new Set(tokens)];
  return {
    regions,
    uniqueNames,
    tokens: uniqueTokens,
    compactCore: stripStopwordsFromCompact(compact),
    compactTitle,
  };
}

function jaccard(left: string[], right: string[]): { score: number; overlap: string[] } {
  const a = new Set(left);
  const b = new Set(right);
  if (a.size === 0 || b.size === 0) return { score: 0, overlap: [] };
  const overlap = [...a].filter((token) => b.has(token));
  const union = a.size + b.size - overlap.length;
  return { score: union > 0 ? overlap.length / union : 0, overlap };
}

function regionsConflict(left: string[], right: string[]): boolean {
  if (left.length === 0 || right.length === 0) return false;
  return !left.some((region) => right.includes(region));
}

function compactTitlesMatch(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (left === right && left.length >= 6) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  return shorter.length >= 8 && longer.includes(shorter);
}

function regionAndCoreMatch(candidate: InstagramTopicFeatures, history: InstagramTopicFeatures): boolean {
  const sharedRegions = candidate.regions.filter((region) => history.regions.includes(region));
  if (sharedRegions.length === 0) return false;
  const stripRegions = (compact: string) =>
    sharedRegions.reduce((next, region) => next.split(region).join(""), compact);
  const left = stripRegions(candidate.compactTitle);
  const right = stripRegions(history.compactTitle);
  if (left.length >= 4 && left === right) return true;
  const { score, overlap } = jaccard(
    candidate.tokens.filter((token) => !candidate.regions.includes(token)),
    history.tokens.filter((token) => !history.regions.includes(token)),
  );
  return overlap.length >= 2 && score >= INSTAGRAM_TOPIC_JACCARD_THRESHOLD;
}

function uniqueNameContextMatch(
  candidate: InstagramTopicFeatures,
  history: InstagramTopicFeatures,
  sharedNames: string[],
): boolean {
  if (sharedNames.length === 0) return false;
  const extra = (features: InstagramTopicFeatures) =>
    features.tokens.filter(
      (token) => !features.uniqueNames.includes(token) && !STOPWORDS.has(token),
    );
  const extraOverlap = extra(candidate).filter((token) => extra(history).includes(token));
  if (extraOverlap.length > 0) return true;
  const sharedRegion = candidate.regions.some((region) => history.regions.includes(region));
  if (sharedRegion) return true;
  if (candidate.regions.length === 0 && history.regions.length === 0) return true;
  const leftover = (features: InstagramTopicFeatures) =>
    sharedNames.reduce((next, name) => next.split(name).join(""), features.compactTitle);
  const left = leftover(candidate);
  const right = leftover(history);
  if (left.length === 0 && right.length === 0) return true;
  return compactTitlesMatch(left, right);
}

export function compareInstagramTopics(
  candidateText: string,
  historyText: string,
  candidateTitle = candidateText,
  historyTitle = historyText,
): InstagramTopicDedupeResult | { duplicate: false; similarity: number; overlappingTokens: string[] } {
  const candidate = extractInstagramTopicFeatures(candidateText, candidateTitle);
  const history = extractInstagramTopicFeatures(historyText, historyTitle);
  const { score, overlap } = jaccard(candidate.tokens, history.tokens);

  if (regionsConflict(candidate.regions, history.regions)) {
    return { duplicate: false, similarity: score, overlappingTokens: overlap };
  }

  if (
    compactTitlesMatch(candidate.compactTitle, history.compactTitle) ||
    regionAndCoreMatch(candidate, history)
  ) {
    return {
      duplicate: true,
      reason: "normalized_title",
      matchedId: "",
      matchedTitle: historyTitle,
      matchedSource: "blog_post",
      similarity: Math.max(score, 1),
      overlappingTokens: overlap,
    };
  }

  if (
    candidate.tokens.length >= 2 &&
    history.tokens.length >= 2 &&
    overlap.length >= 2 &&
    score >= INSTAGRAM_TOPIC_JACCARD_THRESHOLD
  ) {
    return {
      duplicate: true,
      reason: "token_jaccard",
      matchedId: "",
      matchedTitle: historyTitle,
      matchedSource: "blog_post",
      similarity: score,
      overlappingTokens: overlap,
    };
  }

  const sharedNames = candidate.uniqueNames.filter((name) => history.uniqueNames.includes(name));
  if (uniqueNameContextMatch(candidate, history, sharedNames)) {
    return {
      duplicate: true,
      reason: "unique_policy_name",
      matchedId: "",
      matchedTitle: historyTitle,
      matchedSource: "blog_post",
      similarity: Math.max(score, 0.55),
      overlappingTokens: [...new Set([...overlap, ...sharedNames])],
    };
  }

  return { duplicate: false, similarity: score, overlappingTokens: overlap };
}

export function collectInstagramCandidateTopicText(candidate: InstagramTopicCandidate): {
  title: string;
  text: string;
} {
  const slugText = candidate.slug.replace(/[-_]+/g, " ");
  const parts = [
    candidate.title,
    slugText,
    candidate.meta_description ?? "",
    (candidate.content ?? "").slice(0, 1200),
    candidate.category ?? "",
    ...(candidate.tags ?? []),
  ];

  try {
    const plan = buildCardnewsPlan({
      slug: candidate.slug,
      title: candidate.title,
      content: candidate.content ?? null,
      meta_description: candidate.meta_description ?? null,
      category: candidate.category ?? null,
      tags: candidate.tags ?? null,
    });
    const cover = plan.cards[0];
    const summary = plan.cards[5];
    parts.push(
      plan.briefingLabel,
      cover?.headline ?? "",
      cover?.subline ?? "",
      ...(summary?.items ?? []),
    );
  } catch {
    // Card plan is additive context; title/body matching still runs.
  }

  return {
    title: candidate.title,
    text: parts.filter(Boolean).join("\n"),
  };
}

function captionLead(caption: string): string {
  const lines = caption
    .split(/\n+/)
    .map((line) => line.replace(/[✅📌✨👉]/g, "").trim())
    .filter((line) => line.length >= 4);
  return lines.slice(0, 3).join(" ");
}

export function findDuplicateInstagramTopic(
  candidate: InstagramTopicCandidate,
  history: InstagramTopicRecord[],
): InstagramTopicDedupeResult {
  const candidateTopic = collectInstagramCandidateTopicText(candidate);
  for (const record of history) {
    if (candidate.id && record.source === "blog_post" && record.id === candidate.id) continue;
    if (candidate.slug && record.slug && candidate.slug === record.slug) {
      return {
        duplicate: true,
        reason: "normalized_title",
        matchedId: record.id,
        matchedTitle: record.title,
        matchedSource: record.source,
        similarity: 1,
        overlappingTokens: [candidate.slug],
      };
    }
    const historyTitle = record.source === "instagram_media" ? captionLead(record.text) || record.title : record.title;
    const compared = compareInstagramTopics(
      candidateTopic.text,
      record.text,
      candidateTopic.title,
      historyTitle,
    );
    if (compared.duplicate) {
      return {
        ...compared,
        matchedId: record.id,
        matchedTitle: record.title || historyTitle,
        matchedSource: record.source,
      };
    }
  }
  return { duplicate: false };
}

export async function loadRecentPublishedInstagramTopics(
  admin: SupabaseClient,
  options: { excludeSlug?: string; limit?: number } = {},
): Promise<InstagramTopicRecord[]> {
  const limit = options.limit ?? INSTAGRAM_TOPIC_HISTORY_POST_LIMIT;
  const { data, error } = await admin
    .from("blog_posts")
    .select("id, slug, title, meta_description, content, instagram_media_id, instagram_published_at")
    .not("instagram_published_at", "is", null)
    .order("instagram_published_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);

  return (data ?? [])
    .filter((row) => row && typeof row === "object")
    .map((row) => {
      const item = row as {
        id?: unknown;
        slug?: unknown;
        title?: unknown;
        meta_description?: unknown;
        content?: unknown;
        instagram_media_id?: unknown;
      };
      const slug = typeof item.slug === "string" ? item.slug : "";
      const title = typeof item.title === "string" ? item.title : "";
      const mediaId = typeof item.instagram_media_id === "string" ? item.instagram_media_id : "";
      const id = typeof item.id === "string" ? item.id : mediaId || slug;
      const meta = typeof item.meta_description === "string" ? item.meta_description : "";
      const content = typeof item.content === "string" ? item.content.slice(0, 1200) : "";
      return {
        source: "blog_post" as const,
        id,
        title,
        slug,
        text: [title, slug.replace(/[-_]+/g, " "), meta, content].filter(Boolean).join("\n"),
      };
    })
    .filter((record) => record.title && record.slug !== options.excludeSlug);
}

export async function fetchLiveInstagramCaptions(
  token: string,
  userId: string,
  limit = INSTAGRAM_TOPIC_LIVE_MEDIA_LIMIT,
): Promise<InstagramTopicRecord[]> {
  const url =
    `${GRAPH}/${encodeURIComponent(userId)}/media` +
    `?fields=id,caption,timestamp&limit=${limit}&access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`live IG media ${res.status}`);
  const json = (await res.json()) as { data?: Array<{ id?: unknown; caption?: unknown }> };
  return (json.data ?? [])
    .map((row) => {
      const id = typeof row.id === "string" ? row.id : "";
      const caption = typeof row.caption === "string" ? row.caption : "";
      return {
        source: "instagram_media" as const,
        id,
        title: captionLead(caption) || caption.slice(0, 80) || id,
        slug: null,
        text: caption,
      };
    })
    .filter((record) => record.id && record.text.trim().length > 0);
}

export async function loadInstagramTopicHistory(input: {
  admin: SupabaseClient;
  token?: string | null;
  userId?: string | null;
  excludeSlug?: string;
}): Promise<InstagramTopicHistory> {
  let records: InstagramTopicRecord[] = [];
  try {
    records = await loadRecentPublishedInstagramTopics(input.admin, {
      excludeSlug: input.excludeSlug,
    });
  } catch {
    records = [];
  }

  let liveLookup: InstagramTopicHistory["liveLookup"] = "skipped";
  if (input.token && input.userId) {
    try {
      const live = await fetchLiveInstagramCaptions(input.token, input.userId);
      liveLookup = "ok";
      const seen = new Set(records.map((record) => record.id));
      for (const item of live) {
        if (seen.has(item.id)) continue;
        records.push(item);
      }
    } catch {
      liveLookup = "failed";
    }
  }

  return { records, liveLookup };
}
