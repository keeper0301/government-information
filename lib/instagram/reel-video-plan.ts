// ============================================================
// Instagram Reels 영상 기획 — blog_posts 텍스트를 짧은 세로 영상 슬라이드로 변환
// ============================================================

import { resolveInstagramCardHook } from "./card-hook";
import { extractCardnewsFacts, extractLabeledPairs, isNonFactCardText } from "./cardnews-facts";
import { completeOverlayPhrase, firstSentence, isCompleteOverlayPhrase } from "./overlay-text";
import { matchesHousingHook, matchesHousingTopic } from "../topic-match";

export type ReelVideoPostInput = {
  title: string;
  content: string | null;
  meta_description: string | null;
  category: string | null;
  slug: string;
};

export type ReelSceneKind = "hook" | "beat" | "list" | "outro";

export type ReelVideoSlide = {
  eyebrow: string;
  title: string;
  body: string;
  kicker?: string;
  kind?: ReelSceneKind;
  label?: string;
  headline?: string;
  hl?: string;
  sub?: string;
  subHl?: string;
  hero?: string;
  items?: string[];
  voice?: string;
  durationSeconds?: number;
};

export type ReelVideoPlan = {
  slides: ReelVideoSlide[];
  durationSeconds: number;
};

export const REEL_SCENE_DURATIONS = {
  hook: 2.2,
  beat: 2.5,
  list: 2.5,
  outro: 2.3,
} as const;

const INFO_KEYWORDS = [
  "대상",
  "지원",
  "신청",
  "기간",
  "서류",
  "소득",
  "금액",
  "문의",
  "자격",
  "마감",
  "거주",
  "방문",
  "공식",
];

const FALLBACK_FACTS = [
  "본문에서 지원 대상 문장을 찾지 못했습니다.",
  "본문에서 지원 혜택 문장을 찾지 못했습니다.",
  "본문에서 신청 방법 문장을 찾지 못했습니다.",
];

const BOILERPLATE_RE = /내 조건에 맞는 정부 지원|정책 정보를 큐레이션|데이터 출처|본 서비스는 정보 안내|이 글에서 확인할 수 있는 것|더 자세한 맞춤 정책|자주 묻는 질문|카테고리 다른 글|마감 놓치지 마세요|관심 있는 정책에 알림|공식 출처를 기준/;
const GENERIC_FACT_RE = /본문에서|공고에서 확인|공식 모집 공고|별도 명시 없음/;

export function stripHtml(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeMarkdown(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/`/g, "");
}

function normalizeLine(input: string): string {
  return stripHtml(input)
    .replace(/^#{1,6}\s*/, "")
    .replace(/^\s*(?:[-–—*•]+|\d+[.)])\s+/, "")
    .replace(/\s*\|\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isUnusableReelFact(text: string): boolean {
  return isNonFactCardText(text) || /제도입니다|정책입니다|마련한 제도|확인하세요\.?$/.test(text);
}

function completeReelFact(text: string, max = 88): string {
  const sentence = firstSentence(text);
  if (isCompleteOverlayPhrase(sentence)) return sentence;
  return completeOverlayPhrase(sentence, max);
}

function contentLines(post: ReelVideoPostInput): string[] {
  const text = decodeMarkdown([post.meta_description, post.content].filter(Boolean).join("\n"));
  return text
    .split(/\n+/)
    .map(normalizeLine)
    .filter((line) => line.length >= 8 && !/^[-: ]+$/.test(line))
    .filter((line) => !BOILERPLATE_RE.test(line) && !isUnusableReelFact(line));
}

function tableValue(lines: string[], labelRe: RegExp): string | null {
  for (const line of lines) {
    if (!labelRe.test(line) || isUnusableReelFact(line)) continue;
    const cleaned = line
      .replace(labelRe, "")
      .replace(/^[:\s|]+/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (/^[은는이가]\s*/.test(cleaned) || isUnusableReelFact(cleaned)) continue;
    if (cleaned.length >= 4) return cleaned;
  }
  return null;
}

function rawTableValue(content: string | null, labelRe: RegExp): string | null {
  if (!content) return null;
  for (const pair of extractLabeledPairs(content)) {
    if (labelRe.test(pair.label) && pair.value.length >= 4 && !isUnusableReelFact(pair.value)) {
      return pair.value;
    }
  }
  for (const row of content.split(/\n+/)) {
    const cells = row
      .split("|")
      .map((cell) => stripHtml(cell).trim())
      .filter(Boolean);
    if (cells.length < 2) continue;
    const label = cells[0].replace(/\s+/g, " ").trim();
    const value = cells.slice(1).join(" · ").replace(/\s+/g, " ").trim();
    if (labelRe.test(label) && value.length >= 4 && !isUnusableReelFact(value)) return value;
  }
  return null;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?。！？]|다\.|요\.)\s+|[\n•]+/)
    .map(normalizeLine)
    .filter((s) => s.length >= 18);
}

function scoreSentence(sentence: string): number {
  let score = Math.min(sentence.length, 100) / 100;
  for (const keyword of INFO_KEYWORDS) {
    if (sentence.includes(keyword)) score += 0.45;
  }
  if (/\d/.test(sentence)) score += 0.45;
  if (/반드시|정확한|확인해야|확인하셔야|공식/.test(sentence)) score -= 0.25;
  return score;
}

function sentenceFact(lines: string[], pattern: RegExp, avoid: RegExp | null = null): string | null {
  const sentences = splitSentences(lines.join("\n"))
    .filter((sentence) => pattern.test(sentence))
    .filter((sentence) => !avoid || !avoid.test(sentence))
    .filter((sentence) => !isUnusableReelFact(sentence))
    .sort((a, b) => scoreSentence(b) - scoreSentence(a));
  return sentences[0] ?? null;
}

function sectionFact(lines: string[], headingRe: RegExp, factRe: RegExp | null = null): string | null {
  for (let i = 0; i < lines.length; i += 1) {
    if (!headingRe.test(lines[i]) || isUnusableReelFact(lines[i])) continue;
    for (const candidate of lines.slice(i + 1, i + 4)) {
      if (candidate.length < 12) continue;
      if (BOILERPLATE_RE.test(candidate) || isUnusableReelFact(candidate)) continue;
      if (factRe && !factRe.test(candidate)) continue;
      return candidate;
    }
  }
  return null;
}

function conciseFact(input: string): string {
  return stripHtml(input)
    .replace(/^(지원 대상|지원 혜택|지원 내용|신청 방법|지원 지역|대상|혜택|신청)\s*[:：]\s*/, "")
    .replace(/가능합니다\.?/g, "가능")
    .replace(/제공합니다\.?/g, "지원")
    .replace(/등의 기준이 적용될 수 있습니다\.?/g, "등 기준 적용")
    .replace(/에 실제 거주하는 /g, " 실제 거주 ")
    .replace(/를 대상으로 하며 /g, " · ")
    .replace(/기준을 적용할 수 있습니다\.?/g, "기준 적용")
    .replace(/기준이 적용될 수 있습니다\.?/g, "기준 적용")
    .replace(/차등 적용될 수 있습니다\.?/g, "차등 적용")
    .replace(/연중 상시 접수하거나 특정 기간에만 접수하는 경우가 있습니다\.?/g, "연중 상시 또는 특정 기간 접수")
    .replace(/특정 기간에만 접수하는 경우가 있습니다\.?/g, "특정 기간 접수")
    .replace(/경우가 있습니다\.?/g, "경우 있음")
    .replace(/부부 합산 소득과 자산 기준을 모두 충족해야 하며, 무주택 요건도 중요한 심사 기준입니다\.?/g, "부부 합산 소득·자산·무주택 요건 확인")
    .replace(/중위소득 180% 이내 등의 기준이 적용될 수 있고 무주택 요건도 중요한 심사 기준입니다\.?/g, "중위소득 180% 이내·무주택 요건 확인")
    .replace(/지원 금액은 대출 종류, 금액, 그리고 가구 소득 수준에 따라/g, "대출 종류·금액·소득 수준별")
    .replace(/신청 기간은 /g, "")
    .replace(/^기간은 /g, "")
    .replace(/이 지원사업은 /g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function firstConcrete(items: Array<string | null | undefined>): string | null {
  for (const item of items) {
    const fact = item ? conciseFact(item) : "";
    if (fact && !GENERIC_FACT_RE.test(fact)) return fact;
  }
  return null;
}


type FactSource =
  | "target"
  | "targetDetail"
  | "targetExtra"
  | "region"
  | "benefit"
  | "benefitSecondary"
  | "benefitExtra"
  | "apply"
  | "applySecondary"
  | "applyExtra";

type LabeledFactCandidate = { label: string; text: string | null | undefined; source: FactSource };
type LabeledFact = { label: string; text: string; source: FactSource };

function concreteLabeledFacts(items: Array<LabeledFactCandidate | null | undefined>, limit = 3): LabeledFact[] {
  const facts: LabeledFact[] = [];
  for (const item of items) {
    const text = item?.text ? conciseFact(item.text) : "";
    if (!item || !text || GENERIC_FACT_RE.test(text) || isUnusableReelFact(text)) continue;
    const duplicate = facts.some((seen) => {
      if (item.source === "region") return seen.source === "region" && seen.text === text;
      return seen.text.includes(text.slice(0, 18)) || text.includes(seen.text.slice(0, 18));
    });
    if (!duplicate) facts.push({ label: item.label, text: completeReelFact(text), source: item.source });
    if (facts.length >= limit) break;
  }
  return facts;
}

function formatLabeledFacts(facts: LabeledFact[]): string {
  return facts.map((fact) => `${fact.label} — ${fact.text}`).join("\n");
}

function distinctSentence(lines: string[], pattern: RegExp, used: Array<string | null | undefined>, avoid: RegExp | null = null): string | null {
  const sentences = splitSentences(lines.join("\n"))
    .filter((sentence) => pattern.test(sentence))
    .filter((sentence) => !avoid || !avoid.test(sentence))
    .filter((sentence) => !isUnusableReelFact(sentence))
    .sort((a, b) => scoreSentence(b) - scoreSentence(a));
  for (const sentence of sentences) {
    const fact = conciseFact(sentence);
    const duplicate = used.filter(Boolean).some((seen) => {
      const normalized = conciseFact(String(seen));
      return normalized.includes(fact.slice(0, 18)) || fact.includes(normalized.slice(0, 18));
    });
    if (!duplicate) return sentence;
  }
  return null;
}

function clampTitle(title: string, max = 74): string {
  const clean = stripHtml(title).replace(/(?:\.{2,}|…)+$/u, "").trim();
  if (clean.length <= max) return clean;
  return completeOverlayPhrase(clean, max);
}

function amountScore(text: string): number {
  const match = text.match(/(\d[\d,.]*)\s*(만|천|억)?\s*원/);
  if (!match) return 0;
  const value = Number(match[1].replace(/,/g, ""));
  const unit = match[2] === "억" ? 10000 : match[2] === "천" ? 1000 : 1;
  return value * unit + (/최대/.test(text) ? 0.1 : 0);
}

function pickMaxAmountHero(texts: Array<string | null | undefined>): string | undefined {
  let best: { score: number; raw: string } | null = null;
  for (const text of texts) {
    if (!text) continue;
    for (const match of text.matchAll(/(?:월\s*)?최대\s*\d[\d,.]*\s*(?:만|천|억)?\s*원|\d[\d,.]*\s*만\s*원/g)) {
      const raw = match[0].replace(/\s+/g, " ").trim();
      const index = match.index ?? 0;
      const window = text.slice(Math.max(0, index - 16), index + raw.length + 16);
      if (/세금|이하\s*조건|조건입니다/.test(window) && !/지원|지급/.test(window)) continue;
      const score = amountScore(raw);
      if (!best || score > best.score) best = { score, raw };
    }
  }
  return best?.raw;
}

function titleRegion(title: string): string | null {
  return title.match(/20\d{2}년\s*([^\s]+구|[^\s]+시|[^\s]+군|[^\s]+도|[^\s]+특별시|[^\s]+광역시)/)?.[1] ?? null;
}

function titleAudience(title: string, category: string): string {
  if (/영유아|아동|육아|보육|장난감|가정/.test(title) || /육아|가족|아동|출산|보육/.test(category)) return "영유아 가정";
  if (/신혼/.test(title)) return "신혼부부";
  if (/청년/.test(title)) return "청년";
  if (/장애인/.test(title) && /노인|어르신/.test(title)) return "어르신·장애인";
  if (/노인|어르신/.test(title)) return "어르신";
  if (/장애인/.test(title)) return "장애인";
  if (/소상공|자영|사업자|창업/.test(title) || /창업|소상공|사업|자영/.test(category)) return "사장님";
  if (matchesHousingHook(title) || matchesHousingHook(category)) return "주거 지원 대상자";
  return "지원 대상자";
}

function titleBenefit(title: string, category: string): string {
  if (/이·미용|이미용/.test(title)) return "이·미용 지원";
  if (/출산장려|출산/.test(title)) return "출산장려금";
  if (/장난감|도서|대여/.test(title)) return "무료 장난감 대여";
  if (/임차료/.test(title)) return "임차료 지원";
  if (/월세|임대료/.test(title)) return "월세 지원";
  if (/이자|대출이자/.test(title)) return "대출이자 지원";
  if (/마음|상담|심리/.test(title)) return "상담 지원";
  if (/대출|융자|자금/.test(title)) return "자금 지원";
  if (/교육|훈련/.test(title)) return "교육 지원";
  if (/공동체|프로그램/.test(title)) return "공동체 활동";
  if (/육아|가족|아동|출산|보육/.test(category)) return "육아 지원";
  return "정부지원";
}

function commentKeywordForReel(title: string, category: string): string {
  if (/소상공|자영|사업자|창업|폐업|상권|신용보증|정책자금/.test(title) || /소상공|사업|자영/.test(category)) return "사장님지원";
  if (matchesHousingTopic(title) || matchesHousingHook(category)) return "주거지원";
  if (/청년|청소년|학생|대학생/.test(title) || /청년|학생|교육/.test(category)) return "청년지원";
  if (/육아|가족|아동|출산|보육/.test(title) || /육아|가족|아동|출산|보육/.test(category)) return "가족지원";
  if (/노인|어르신|장애인/.test(title) || /노년/.test(category)) return "어르신지원";
  return titleBenefit(title, category).replace(/\s+/g, "") || "정책확인";
}

function makeReadableCoverTitle(title: string, category: string): string {
  const clean = stripHtml(title);
  const region = titleRegion(clean);
  const audience = titleAudience(clean, category);
  const benefit = titleBenefit(clean, category);
  return [region, audience, benefit].filter(Boolean).join(" · ");
}

function buildArticleFacts(post: ReelVideoPostInput) {
  const lines = contentLines(post);
  const targetFromTable = rawTableValue(post.content, /^지원\s*대상|^대상/) || tableValue(lines, /^지원\s*대상|^대상/);
  const benefitFromTable = rawTableValue(post.content, /^지원\s*(혜택|내용|금액|한도)|^혜택|^금액/) || tableValue(lines, /^지원\s*(혜택|내용|금액|한도)|^혜택|^금액/);
  const amountFromTable = rawTableValue(post.content, /^지원\s*(금액|한도|액)|^금액|^한도|^지원액/) || tableValue(lines, /^지원\s*(금액|한도|액)|^금액|^한도|^지원액/);
  const applyFromTable = rawTableValue(post.content, /^(신청\s*방법|신청)(?!\s*(기간|시기|자격|마감))/) || tableValue(lines, /^(신청\s*방법|신청)(?!\s*(기간|시기|자격|마감))/);
  const periodFromTable = rawTableValue(post.content, /^신청\s*(기간|마감)|^접수\s*기간|^기간|^마감/) || tableValue(lines, /^신청\s*(기간|마감)|^접수\s*기간|^기간|^마감/);
  const docsFromTable = rawTableValue(post.content, /^제출\s*서류|^필요\s*서류|^서류/) || tableValue(lines, /^제출\s*서류|^필요\s*서류|^서류/);
  const placeFromTable = rawTableValue(post.content, /^접수처|^신청\s*(장소|기관|처)|^문의|^담당/) || tableValue(lines, /^접수처|^신청\s*(장소|기관|처)|^문의|^담당/);
  const regionFromTable = rawTableValue(post.content, /^지원\s*지역|^지역/) || tableValue(lines, /^지원\s*지역|^지역/);

  const targetSentence = sentenceFact(
    lines,
    /대상|거주|신혼|청년|소상공|사업자|노인|어르신|장애인|가구|무주택|소득|혼인|영구임대/,
    /반드시|공식 안내|정확한 자격 조건/,
  );
  const targetSecondary = sentenceFact(
    lines,
    /소득|무주택|혼인|연령|주민등록|거주|영구임대주택/,
    /지원 금액|월 최대|총 지원|혜택|이·미용|받을 수 있|지원합니다/,
  );
  const residenceOrAgeSection = sectionFact(lines, /나이|지역|거주|대상/, /거주|신혼|청년|혼인|연령|대상/);
  const incomeOrAssetSection = sectionFact(lines, /소득|자격|자산|무주택/, /소득|자산|무주택|중위소득|요건/);

  const benefitSentence = sentenceFact(
    lines,
    /지원 금액|지원 내용|지원 혜택|대출 이자|현금 지원|월 최대|최대|프로그램|활동|자원 연계|현물대여|금액|혜택/,
    /구체적인 내용은|확인해야/,
  );
  const benefitSection = sectionFact(lines, /지원|혜택|금액|내용/, /지원|이자|현금|월 최대|최대|금액|대여|프로그램|혜택/);
  const benefitSecondary = sentenceFact(lines, /월 최대|최대|한도|금액|계좌|프로그램|장소|전문가|자원/);

  const applySentence = sentenceFact(lines, /신청|방문|접수|주민센터|관리사무소|공식|복지로|누리집|마감|기간/);
  const deadlineSentence = sentenceFact(lines, /신청 기간|마감일|상시|연중|현재.*명시|최신 공고/);
  const applySection = sectionFact(lines, /신청|접수|방법/, /신청|방문|접수|주민센터|누리집|복지로|기간|서류/);

  const cardFacts = extractCardnewsFacts({
    title: post.title,
    content: post.content,
    meta_description: post.meta_description,
  });
  const target = cardFacts.eligibility[0] || targetFromTable || targetSentence || regionFromTable || FALLBACK_FACTS[0];
  const benefit = cardFacts.benefits[0] || benefitFromTable || amountFromTable || benefitSection || benefitSentence || FALLBACK_FACTS[1];
  const apply = cardFacts.apply[0] || applyFromTable || applySection || applySentence || FALLBACK_FACTS[2];
  const targetDetail = firstConcrete([residenceOrAgeSection, targetSecondary, targetSentence].filter((fact) => fact !== target));
  const targetExtra = firstConcrete([incomeOrAssetSection, distinctSentence(lines, /소득|무주택|혼인|연령|주민등록/, [target, targetSecondary], /지원 금액|월 최대|총 지원|혜택/)]);
  const amountOrSecondaryRaw = amountFromTable || benefitSecondary;
  const amountOrSecondary = amountOrSecondaryRaw && !/공식 모집 공고에서 확인|공고에서 확인/.test(amountOrSecondaryRaw) ? amountOrSecondaryRaw : null;
  const benefitExtra = distinctSentence(lines, /월 최대|최대|한도|금액|대출 종류|소득 수준|차등|계좌|프로그램|장소|전문가|자원/, [benefit, amountOrSecondary], /공식 모집 공고에서 확인|공고에서 확인/);
  const applyPeriod = periodFromTable || deadlineSentence;
  const applyPlaceOrDocs = placeFromTable || docsFromTable;
  const applyExtra = distinctSentence(lines, /서류|접수처|방문|주민센터|누리집|복지로|신청 기간|마감|상시|연중/, [apply, applyPeriod, applyPlaceOrDocs]);

  return {
    target,
    targetRegion: titleRegion(post.title) || regionFromTable,
    targetDetail: targetDetail && targetDetail !== target ? targetDetail : null,
    targetSecondary: targetSecondary && targetSecondary !== target ? targetSecondary : null,
    targetExtra,
    benefit,
    benefitSecondary: amountOrSecondary && amountOrSecondary !== benefit ? amountOrSecondary : null,
    benefitExtra,
    apply,
    applySecondary: applyPeriod && applyPeriod !== apply ? applyPeriod : null,
    applyExtra: applyPlaceOrDocs || applyExtra,
  };
}

export function buildReelVideoPlan(post: ReelVideoPostInput): ReelVideoPlan {
  const category = post.category ?? "정책정보";
  const title = clampTitle(post.title);
  const readableCoverTitle = makeReadableCoverTitle(post.title, category);
  const facts = buildArticleFacts(post);
  const coverHook = resolveInstagramCardHook({
    title: post.title,
    description: post.meta_description,
    category,
  });

  const eligibilityFacts = concreteLabeledFacts([
    { label: "대상", text: facts.target, source: "target" },
    { label: "거주", text: facts.targetDetail, source: "targetDetail" },
    { label: "소득", text: facts.targetExtra, source: "targetExtra" },
    facts.targetRegion ? { label: "지역", text: facts.targetRegion, source: "region" } : null,
  ], 3);
  const benefitFacts = concreteLabeledFacts([
    { label: "지원", text: facts.benefit, source: "benefit" },
    { label: "금액", text: facts.benefitSecondary, source: "benefitSecondary" },
    { label: "기준", text: facts.benefitExtra, source: "benefitExtra" },
  ], 3);
  const applyFacts = concreteLabeledFacts([
    { label: "접수", text: facts.apply, source: "apply" },
    { label: "기간", text: facts.applySecondary, source: "applySecondary" },
    { label: "준비", text: facts.applyExtra, source: "applyExtra" },
  ], 3);
  const searchCue = readableCoverTitle.split(" · ").slice(-2).join(" ") || "정책명";
  const commentKeyword = commentKeywordForReel(post.title, category);

  const amountHero = pickMaxAmountHero([
    post.title,
    post.meta_description,
    facts.benefitSecondary,
    facts.benefit,
    facts.benefitExtra,
  ]) ?? [post.title, post.meta_description, facts.benefit, facts.benefitSecondary].filter(Boolean).join(" ").match(/연\s*\d+\s*매/)?.[0]
    ?? [post.title, post.meta_description, facts.benefit].filter(Boolean).join(" ").match(/\d+\s*매/)?.[0];

  const usableItem = (text: string) => text.length >= 4 && text !== facts.targetRegion;
  const cleanItem = (text: string) => text.replace(/^[✓✔]\s*/, "").trim();
  const cardFacts = extractCardnewsFacts({
    title: post.title,
    content: post.content,
    meta_description: post.meta_description,
  });
  const eligibilityItems = [
    ...cardFacts.eligibility,
    ...eligibilityFacts.map((fact) => cleanItem(fact.text)),
  ].map((text) => completeReelFact(text)).filter(usableItem).filter((item, index, all) => all.indexOf(item) === index).slice(0, 3);
  const benefitItems = [
    ...cardFacts.benefits.filter((item) => item !== post.title),
    ...benefitFacts.map((fact) => cleanItem(fact.text)),
  ].map((text) => completeReelFact(text)).filter(usableItem).filter((item, index, all) => all.indexOf(item) === index).slice(0, 3);
  const applyItems = [
    ...cardFacts.apply,
    ...applyFacts.map((fact) => cleanItem(fact.text)),
  ].map((text) => completeReelFact(text)).filter(usableItem).filter((item, index, all) => all.indexOf(item) === index).slice(0, 3);
  if (eligibilityItems.length === 0) eligibilityItems.push("대상 조건은 공식 안내에서 확인");
  if (benefitItems.length === 0) benefitItems.push("지원 내용은 공식 안내에서 확인");
  if (applyItems.length === 0) applyItems.push("신청 방법은 공식 안내에서 확인");
  const hookHeadline = readableCoverTitle;
  const beatHeadline = amountHero ? "지원 규모" : "무엇이 달라지나";
  const caveatItems = [
    facts.applySecondary ? conciseFact(facts.applySecondary) : "신청 기간은 공식 공고 기준",
    "자격·금액은 지역·소득에 따라 달라질 수 있음",
    "최종 조건은 공식 신청처에서 확인",
  ].slice(0, 3);

  const slides: ReelVideoSlide[] = [
    {
      eyebrow: `${category} · keepioo`,
      kicker: title,
      title: hookHeadline,
      headline: hookHeadline,
      hl: amountHero && hookHeadline.includes(amountHero) ? amountHero : titleRegion(post.title) ?? undefined,
      label: category,
      sub: coverHook.label,
      body: `${coverHook.label}\n조건\n혜택\n방법`,
      kind: "hook",
      durationSeconds: REEL_SCENE_DURATIONS.hook,
      voice: `${readableCoverTitle}.`,
    },
    {
      eyebrow: "01",
      title: "조건",
      label: "대상·조건",
      headline: "누가 해당하나",
      body: formatLabeledFacts(eligibilityFacts),
      kind: "list",
      items: eligibilityItems,
      durationSeconds: REEL_SCENE_DURATIONS.list,
      voice: eligibilityItems[0] ?? "대상 조건을 확인하세요.",
    },
    {
      eyebrow: "02",
      title: "혜택",
      label: "핵심 지원",
      headline: beatHeadline,
      body: formatLabeledFacts(benefitFacts),
      kind: amountHero ? "beat" : "list",
      hero: amountHero || undefined,
      items: benefitItems,
      sub: benefitItems[0],
      durationSeconds: amountHero ? REEL_SCENE_DURATIONS.beat : REEL_SCENE_DURATIONS.list,
      voice: amountHero ? `${amountHero} 지원.` : (benefitItems[0] ?? "지원 내용을 확인하세요."),
    },
    {
      eyebrow: "03",
      title: "방법",
      label: "신청 방법",
      headline: "어디서 신청하나",
      body: formatLabeledFacts(applyFacts),
      kind: "list",
      items: applyItems,
      durationSeconds: REEL_SCENE_DURATIONS.list,
      voice: applyItems[0] ?? "공식 접수처에서 신청하세요.",
    },
    {
      eyebrow: "04",
      title: "체크",
      label: "신청 전 확인",
      headline: "신청 전에 볼 점",
      body: caveatItems.join("\n"),
      kind: "list",
      items: caveatItems,
      durationSeconds: REEL_SCENE_DURATIONS.list,
      voice: "신청 전에 기간과 공식 접수처를 확인하세요.",
    },
    {
      eyebrow: "05",
      title: "요약",
      label: "저장 요약",
      headline: "한눈에 다시 보기",
      body: [
        eligibilityItems[0] ? `대상 — ${eligibilityItems[0]}` : null,
        benefitItems[0] ? `지원 — ${benefitItems[0]}` : null,
        applyItems[0] ? `신청 — ${applyItems[0]}` : null,
      ].filter(Boolean).join("\n"),
      kind: "list",
      items: [
        eligibilityItems[0] ? `대상 ${eligibilityItems[0]}` : "대상은 공식 안내에서 확인",
        amountHero ? `지원 ${amountHero}` : (benefitItems[0] ? `지원 ${completeReelFact(benefitItems[0], 42)}` : "지원 내용은 공식 안내에서 확인"),
        applyItems[0] ? `신청 ${applyItems[0].replace(/^신청\s*방법은\s*/, "")}` : "신청 방법은 공식 안내에서 확인",
      ],
      durationSeconds: REEL_SCENE_DURATIONS.list,
      voice: "대상과 지원, 신청 방법을 다시 확인하세요.",
    },
    {
      eyebrow: "저장",
      title: "체크",
      label: "저장 · 팔로우",
      headline: "저장해 두고\n신청할 때 꺼내 보세요",
      hl: "저장",
      sub: "@keepioo_official 팔로우",
      subHl: "@keepioo_official",
      body: `저장해 두고 신청할 때 꺼내 보세요\n@keepioo_official 팔로우\n댓글 키워드\n${commentKeyword}\nkeepioo에서 ${searchCue} 검색`,
      kind: "outro",
      durationSeconds: REEL_SCENE_DURATIONS.outro,
      voice: "저장해 두고 신청할 때 꺼내 보세요.",
    },
  ];
  const durationSeconds = slides.reduce((sum, slide) => sum + (slide.durationSeconds ?? 2.5), 0);
  return {
    durationSeconds: Math.min(19, Math.max(15, durationSeconds)),
    slides,
  };
}
