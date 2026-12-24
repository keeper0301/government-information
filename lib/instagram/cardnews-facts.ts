// ============================================================
// Card news fact extraction — tables, bullets, and concrete sentences
// ============================================================
// Question headings ("지원 내용은 무엇인가요?") and TOC labels
// ("신청 방법") are not facts. Label stripping only applies to
// colon/separator key-value lines, never to particles like 은/는.
// ============================================================

import { clampWithoutStackedEllipsis, completeOverlayPhrase, dedupeHeadingBody } from "./overlay-text";

const GENERIC_FACT_RE = /본문에서|공고에서 확인|공식 모집 공고|별도 명시 없음/;
const BOILERPLATE_RE =
  /내 조건에 맞는 정부 지원|정책 정보를 큐레이션|데이터 출처|본 서비스는 정보 안내|이 글에서 확인할 수 있는 것|더 자세한 맞춤 정책|자주 묻는 질문|카테고리 다른 글|마감 놓치지 마세요|관심 있는 정책에 알림|공식 출처를 기준|나에게 맞는 정책 찾기/;
const QUESTION_RE =
  /[?？]\s*$|무엇인가요|인가요$|할까요|어떻게\s*신청|누가\s*(받을|신청)|어떤\s*지원|무엇을\s*받/;
const TOC_LABEL_RE =
  /^(지원\s*(대상|내용|금액|혜택|한도)|신청\s*(방법|기간|자격|시기|절차)|접수\s*(기간|처)|제출\s*서류|필요\s*서류)(\s*\([^)]*\))?$/;
const INTRO_NARRATIVE_RE =
  /제도입니다|정책입니다|마련(한|되었)|알아보겠|확인해\s*보세요|중요합니다|도움이\s*될|살펴보|참고하세요/;
const KEY_VALUE_RE =
  /^(지원\s*대상|지원\s*혜택|지원\s*내용|지원\s*금액|지원\s*한도|신청\s*방법|신청\s*기간|신청\s*시기|접수\s*기간|접수처|대상|혜택|금액|기간|신청)\s*[:：\-–—]\s*(.+)$/;
const EXAMPLE_RE = /예를\s*들어|예컨대|가령|이를테면|예를들면/;
const FAQ_RE = /^(?:Q|A|질문|답변)[\.\:\s]|자주\s*묻는\s*질문/;
const SPECULATIVE_RE = /가능성이\s*높|포함될\s*수\s*있습니다|해당될\s*수\s*있습니다|\(예상\)/;
const DOCUMENT_PREP_RE = /서류를 미리 준비|제출\s*서류|필요(?:한)?\s*서류|공고문을 통해|증빙\s*서류/;
const APPLY_PENDING_RE =
  /신청\s*방법.{0,48}(?:공지되지|아직\s*구체|추후.{0,24}공고|공식\s*공고)|공지되지\s*않았/;
const APPLY_CTA_RE = /신청\s*방법을\s*확인하세요|거주\s*조건\s*및\s*신청\s*방법/;
const APPLY_HEDGE_RE = /될\s*수\s*있습니다|가능성이\s*높|사례를\s*보면/;
const APPLY_METHOD_RE =
  /온라인\s*(?:접수|신청)?\s*또는\s*방문\s*(?:접수|신청)|방문\s*(?:접수|신청)|온라인\s*(?:접수|신청)|주민센터|행정복지센터|읍면사무소|비즈정보|복지로|누리집|원스톱/;
const GUIDE_INTRO_RE = /본 가이드를 통해|핵심 정보를 확인|도움을 얻으시길/;

export type CardnewsFactGroups = {
  eligibility: string[];
  benefits: string[];
  apply: string[];
};

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripTags(input: string): string {
  return decodeEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|tr|table|ul|ol|section)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function cleanText(input: string): string {
  return stripTags(input)
    .replace(/\s+/g, " ")
    .replace(/\s+([,.:;)\]])/g, "$1")
    .replace(/([(\[])\s+/g, "$1")
    .trim();
}

export function clampCardText(text: string, max: number): string {
  return clampWithoutStackedEllipsis(dedupeHeadingBody(text), max);
}

export function compactCardFact(text: string, max: number): string {
  return completeOverlayPhrase(dedupeHeadingBody(text), max);
}

export function stripCardLabel(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const keyed = clean.match(KEY_VALUE_RE);
  if (keyed?.[2]) return keyed[2].trim();
  return clean;
}

export function isNonFactCardText(text: string): boolean {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length < 2) return true;
  if (GENERIC_FACT_RE.test(clean) || BOILERPLATE_RE.test(clean)) return true;
  if (QUESTION_RE.test(clean) || TOC_LABEL_RE.test(clean) || FAQ_RE.test(clean)) return true;
  if (EXAMPLE_RE.test(clean)) return true;
  if (/^\([^)]*기준\)\s*(신청\s*방법|지원\s*(내용|금액|대상))?$/.test(clean)) return true;
  if (/^(신청\s*자격\s*)?한눈에$/.test(clean)) return true;
  if (/^[은는이가을를의에로]\s/.test(clean)) return true;
  if (/지원\s*대상/.test(clean) && /신청\s*방법/.test(clean) && /지원\s*(금액|내용|혜택)/.test(clean)) return true;
  return false;
}

function isConditionAmount(text: string): boolean {
  return /조건입니다|이하\s*조건|세금\s*\d|매출\s*\d/.test(text) && !/지원합니다|받을 수 있|지급/.test(text);
}

function amountScore(text: string): number {
  const match = text.match(/(\d[\d,.]*)\s*(만|천|억)?\s*원/);
  if (!match) return 0;
  const value = Number(match[1].replace(/,/g, ""));
  const unit = match[2] === "억" ? 10000 : match[2] === "천" ? 1000 : 1;
  return value * unit;
}

function expandBenefitValues(values: string[]): string[] {
  const expanded: string[] = [];
  for (const value of values) {
    const parts = value
      .split(/(?=(?:첫째|둘째|셋째|넷째)(?:\s*이상)?\s*[:：])/)
      .map((part) => part.trim())
      .filter((part) => part.length >= 4);
    if (parts.length > 1) {
      expanded.push(...parts.sort((a, b) => amountScore(b) - amountScore(a)));
    } else {
      expanded.push(value);
    }
  }
  return expanded;
}

function isIntroNarrative(text: string): boolean {
  return INTRO_NARRATIVE_RE.test(text) && !/\d+\s*(만\s*원|개월|세|매)/.test(text);
}

function isProcessStep(text: string): boolean {
  return /신청서|증빙서류|다운로드|통장\s*사본|서류\s*준비|방문\s*준비|결과\s*통보|심사\s*및|지원금\s*수령|서류를 미리 준비|심사가 진행|개별 통보|소요될 수/.test(text);
}

function usableFact(text: string | null | undefined): string | null {
  if (!text) return null;
  const clean = dedupeHeadingBody(
    stripCardLabel(cleanText(text).replace(/^[\s✓✔✗✘•·\-–—*]+/, "").trim()),
  );
  if (!clean || isNonFactCardText(clean) || isIntroNarrative(clean)) return null;
  if (/^[✗✘]|지원\s*불가|불가합니다|해당하지 않는/.test(clean)) return null;
  if (clean.length < 4) return null;
  return clean;
}

function listItemHtmlToFact(html: string): string | null {
  const heading = html.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1];
  const paragraphs = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => match[1]);
  if (heading && paragraphs.length > 0) {
    const body = usableFact(paragraphs.join(" "));
    if (body) return body;
    return usableFact(heading);
  }
  return usableFact(html);
}

export function extractLabeledPairs(content: string): Array<{ label: string; value: string }> {
  return [...parseHtmlTables(content), ...parseMarkdownTables(content), ...parseKeyValueLines(content)];
}

function parseHtmlTables(content: string): Array<{ label: string; value: string }> {
  const pairs: Array<{ label: string; value: string }> = [];
  const tables = content.match(/<table[\s\S]*?<\/table>/gi) ?? [];
  for (const table of tables) {
    const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((match) => match[0]);
    if (rows.length === 0) continue;
    const parsed = rows.map((row) =>
      [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => cleanText(cell[1])),
    ).filter((cells) => cells.some(Boolean));
    if (parsed.length === 0) continue;
    const headerLooksLikeLabels = parsed[0].every((cell) =>
      /지원|신청|대상|금액|내용|기간|방법|시기|혜택|서류|문의/.test(cell),
    );
    if (parsed.length >= 2 && (headerLooksLikeLabels || /<th[\s>]/i.test(rows[0] ?? ""))) {
      const headers = parsed[0];
      for (const row of parsed.slice(1)) {
        headers.forEach((label, index) => {
          const value = row[index];
          if (label && value) pairs.push({ label, value });
        });
      }
      continue;
    }
    for (const cells of parsed) {
      if (cells.length >= 2) pairs.push({ label: cells[0], value: cells.slice(1).join(" · ") });
    }
  }
  return pairs;
}

function parseMarkdownTables(content: string): Array<{ label: string; value: string }> {
  const pairs: Array<{ label: string; value: string }> = [];
  const lines = content.split(/\n+/).map((line) => line.trim()).filter((line) => line.includes("|"));
  const rows = lines
    .filter((line) => !/^\|?\s*:?-{3,}/.test(line.replace(/\|/g, "")))
    .map((line) => line.split("|").map((cell) => cleanText(cell)).filter(Boolean));
  if (rows.length === 0) return pairs;
  const headerLooksLikeLabels = rows[0].length >= 3 && rows[0].every((cell) =>
    /지원|신청|대상|금액|내용|기간|방법|시기|혜택/.test(cell),
  );
  if (headerLooksLikeLabels && rows.length >= 2) {
    const headers = rows[0];
    for (const row of rows.slice(1)) {
      headers.forEach((label, index) => {
        const value = row[index];
        if (label && value) pairs.push({ label, value });
      });
    }
    return pairs;
  }
  for (const cells of rows) {
    if (cells.length >= 2) pairs.push({ label: cells[0], value: cells.slice(1).join(" · ") });
  }
  return pairs;
}

function parseKeyValueLines(content: string): Array<{ label: string; value: string }> {
  const pairs: Array<{ label: string; value: string }> = [];
  for (const raw of stripTags(content).split(/\n+/)) {
    const match = raw.replace(/\s+/g, " ").trim().match(KEY_VALUE_RE);
    if (match?.[1] && match[2]) pairs.push({ label: match[1], value: match[2] });
  }
  return pairs;
}

function parseBullets(content: string): string[] {
  const items: string[] = [];
  for (const match of content.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
    const fact = listItemHtmlToFact(match[1]);
    if (fact) items.push(fact);
  }
  for (const line of content.split(/\n+/)) {
    if (!/^\s*([-*•✓✔]|(\d+)[.)])\s+/.test(line)) continue;
    const fact = usableFact(line.replace(/^\s*([-*•✓✔]|(\d+)[.)])\s+/, ""));
    if (fact) items.push(fact);
  }
  return items;
}

function contentLines(content: string): string[] {
  return stripTags(content)
    .split(/\n+/)
    .map((line) => line.replace(/^#{1,6}\s*/, "").replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 6);
}

function applyMethodKey(text: string): string {
  return text
    .replace(/신청\s*방법은\s*/g, "")
    .replace(/접수/g, "신청")
    .replace(/될\s*수\s*있습니다\.?/g, "")
    .replace(/[^\uac00-\ud7a3a-zA-Z0-9]/g, "");
}

export function cardFactsOverlap(left: string, right: string): boolean {
  const a = left.replace(/\s+/g, " ").trim();
  const b = right.replace(/\s+/g, " ").trim();
  if (!a || !b) return false;
  if (a.includes(b.slice(0, 16)) || b.includes(a.slice(0, 16))) return true;
  if (a.includes(b) || b.includes(a)) return true;
  const onlineVisit = (text: string) => /온라인/.test(text) && /방문/.test(text);
  if (onlineVisit(a) && onlineVisit(b)) return true;
  const keyA = applyMethodKey(a);
  const keyB = applyMethodKey(b);
  return keyA.length >= 6 && keyB.length >= 6 && (keyA.includes(keyB) || keyB.includes(keyA));
}

function isHeadingLikeFact(text: string): boolean {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= 24 && !/(?:다|요|음|함|까)[.。．!?？]?$/u.test(clean);
}

function polishApplyFact(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (APPLY_PENDING_RE.test(clean) && !APPLY_HEDGE_RE.test(clean)) return clean;
  const method = clean.match(APPLY_METHOD_RE)?.[0]?.replace(/\s+/g, " ").trim();
  if (method && APPLY_HEDGE_RE.test(clean)) return method;
  if (method && isHeadingLikeFact(clean) && /온라인/.test(clean) && /방문/.test(clean)) return method;
  return clean;
}

function applyFactRank(text: string): number {
  if (APPLY_PENDING_RE.test(text) && !APPLY_HEDGE_RE.test(text)) return 3;
  if (APPLY_METHOD_RE.test(text) && !APPLY_HEDGE_RE.test(text) && !isHeadingLikeFact(text)) return 2;
  if (APPLY_METHOD_RE.test(text) && !APPLY_HEDGE_RE.test(text)) return 1;
  if (APPLY_METHOD_RE.test(text)) return 0;
  return 1;
}

export function refineApplyFacts(items: string[]): string[] {
  const usable = items.filter((item) => {
    if (!item || GUIDE_INTRO_RE.test(item) || APPLY_CTA_RE.test(item) || isNonFactCardText(item)) return false;
    if (
      /\d[\d,.]*\s*(?:만|천|억)?\s*원/.test(item)
      && /지원|지급/.test(item)
      && !APPLY_METHOD_RE.test(item)
    ) {
      return false;
    }
    return true;
  });
  const hasPending = usable.some((item) => APPLY_PENDING_RE.test(item) && !APPLY_HEDGE_RE.test(item));
  const filtered = hasPending
    ? usable.filter((item) => {
      if (APPLY_HEDGE_RE.test(item)) return false;
      if (isHeadingLikeFact(item) && /온라인|방문/.test(item)) return false;
      return APPLY_PENDING_RE.test(item) || APPLY_METHOD_RE.test(item) || /기간|마감|상시/.test(item);
    })
    : usable.filter((item) => !(
      isHeadingLikeFact(item)
      && usable.some((other) => other !== item && cardFactsOverlap(item, other))
    ));
  const polished = filtered.map((item) => polishApplyFact(item)).filter(Boolean);
  const unique: string[] = [];
  for (const item of polished) {
    const overlapAt = unique.findIndex((seen) => cardFactsOverlap(seen, item));
    if (overlapAt < 0) {
      unique.push(item);
      continue;
    }
    if (applyFactRank(item) > applyFactRank(unique[overlapAt]) || (
      applyFactRank(item) === applyFactRank(unique[overlapAt]) && item.length > unique[overlapAt].length
    )) {
      unique[overlapAt] = item;
    }
  }
  return unique;
}

function uniqueFacts(items: Array<string | null | undefined>): string[] {
  const seen: string[] = [];
  for (const item of items) {
    const clean = usableFact(item);
    if (!clean) continue;
    if (seen.some((prev) => cardFactsOverlap(prev, clean))) continue;
    seen.push(clean);
  }
  return seen;
}

function tableValues(pairs: Array<{ label: string; value: string }>, labelRe: RegExp): string[] {
  return pairs.filter((pair) => labelRe.test(pair.label)).map((pair) => pair.value);
}

function sentenceFacts(lines: string[], pattern: RegExp): string[] {
  const facts: string[] = [];
  for (const line of lines) {
    if (isHeadingLikeFact(line) && !APPLY_METHOD_RE.test(line) && !APPLY_PENDING_RE.test(line)) continue;
    const sentences = line.split(/(?<=[.!?。]|다\.|요\.)\s+/);
    for (const sentence of sentences) {
      if (!pattern.test(sentence)) continue;
      const fact = usableFact(sentence);
      if (fact) facts.push(fact);
    }
  }
  return facts;
}

export function extractCardnewsFacts(input: {
  title: string;
  content: string | null;
  meta_description: string | null;
}): CardnewsFactGroups {
  const content = input.content ?? "";
  const pairs = [...parseHtmlTables(content), ...parseMarkdownTables(content), ...parseKeyValueLines(content)];
  const bullets = parseBullets(content);
  const lines = contentLines([input.meta_description, content].filter(Boolean).join("\n"));

  const eligibility = uniqueFacts([
    ...tableValues(pairs, /지원\s*대상|^대상$|자격/),
    ...bullets.filter((item) =>
      /거주|만\s*\d+\s*세|개월|수급자|무주택|연령|사업자등록|주민등록|운송\s*사업자|사업자/.test(item)
      && !isProcessStep(item)
      && !DOCUMENT_PREP_RE.test(item)
      && !SPECULATIVE_RE.test(item),
    ),
    ...sentenceFacts(lines, /만\s*\d+\s*세|(?:거주|고용).{0,12}\d+\s*개월|\d+\s*개월\s*이상|수급자|무주택|주민등록을 두고|계속 거주|사업자등록|운송\s*사업자/).filter(
      (item) => !isProcessStep(item) && !DOCUMENT_PREP_RE.test(item) && !SPECULATIVE_RE.test(item),
    ),
  ]);

  const benefits = uniqueFacts([
    ...expandBenefitValues(tableValues(pairs, /지원\s*(금액|내용|혜택|한도)|^금액$|^혜택$/)),
    ...bullets.filter((item) => /\d[\d,.]*\s*만\s*원|\d+\s*매|월\s*최대/.test(item) && !/초과|이하|불가/.test(item) && !isProcessStep(item) && !isConditionAmount(item)),
    ...sentenceFacts(lines, /월\s*최대|최대\s*\d[\d,.]*\s*(?:만|천|억)?\s*원|\d+\s*매|(?:지원|지급|받).{0,16}\d[\d,.]*\s*만\s*원|\d[\d,.]*\s*만\s*원.{0,16}(?:지원|지급)/).filter(
      (item) => !isProcessStep(item) && !isConditionAmount(item),
    ),
    ...sentenceFacts(
      [input.meta_description ?? ""].filter(Boolean),
      /월\s*최대|최대\s*\d[\d,.]*\s*(?:만|천|억)?\s*원|\d+\s*매|(?:지원|지급|받).{0,16}\d[\d,.]*\s*만\s*원|\d[\d,.]*\s*만\s*원.{0,16}(?:지원|지급)/,
    ).filter((item) => !isConditionAmount(item)),
  ]);
  if (benefits.length === 0 && input.meta_description) {
    const fallback = usableFact(input.meta_description);
    if (fallback && !isConditionAmount(fallback)) benefits.push(fallback);
  }

  const apply = refineApplyFacts(uniqueFacts([
    ...tableValues(pairs, /신청\s*방법|접수처|신청\s*장소/),
    ...bullets.filter((item) => /방문|온라인|주민센터|행정복지센터|읍면사무소|비즈정보|복지로|누리집|원스톱|신청\s*방법/.test(item)),
    ...sentenceFacts(
      lines,
      /방문\s*신청|온라인으로|온라인\s*접수|방문\s*접수|온라인\s*또는\s*방문|행정복지센터에 방문|읍면사무소|비즈정보|원스톱|신청\s*방법/,
    ),
    ...tableValues(pairs, /신청\s*(기간|시기)|접수\s*기간/),
  ]));

  return { eligibility, benefits, apply };
}

export function pickCardnewsHero(facts: string[], extras: Array<string | null | undefined>): string | undefined {
  const maxAmountRe = /(?:월\s*)?최대\s*\d[\d,.]*\s*(?:만|천|억)?\s*원/;
  const amountRe = /(?:월\s*)?최대\s*\d[\d,.]*\s*(?:만|천|억)?\s*원|\d[\d,.]*\s*만\s*원/;
  const voucherRe = /연\s*\d+\s*매|(?:반기별)\s*\d+\s*매|\d+\s*매/;
  const texts = [...extras, ...facts];
  for (const text of texts) {
    const amount = text?.match(maxAmountRe)?.[0];
    if (amount) return amount.replace(/\s+/g, " ").trim();
  }
  for (const text of texts) {
    const amount = text?.match(amountRe)?.[0];
    if (amount) return amount.replace(/\s+/g, " ").trim();
  }
  for (const text of [...extras, ...facts]) {
    const yearly = text?.match(/연\s*\d+\s*매/)?.[0];
    if (yearly) return yearly.replace(/\s+/g, " ").trim();
  }
  for (const text of [...extras, ...facts]) {
    const voucher = text?.match(voucherRe)?.[0];
    if (voucher) return voucher.replace(/\s+/g, " ").trim();
  }
  return undefined;
}

