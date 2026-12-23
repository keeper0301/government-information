// ============================================================
// Overlay text fitting — Hangul keep-all wrap + width-based font fit
// ============================================================
// Satori default wrapping splits Hangul inside a word ("지원합니 / 다").
// We measure Pretendard advances, wrap only on spaces, and shrink the
// font until the line budget fits. Ellipsis is never appended after
// '.', ',', or an existing ellipsis.
// ============================================================

import { readFileSync } from "node:fs";
import { join } from "node:path";

export type OverlayFontWeight = 500 | 600 | 700 | 800 | 900;

type FontTables = {
  unitsPerEm: number;
  advances: Map<number, number>;
  fallbackAdvance: number;
};

const FONT_FILES: Record<OverlayFontWeight, string> = {
  500: "Pretendard-Medium.ttf",
  600: "Pretendard-SemiBold.ttf",
  700: "Pretendard-Bold.ttf",
  800: "Pretendard-ExtraBold.ttf",
  900: "Pretendard-Black.ttf",
};

const fontCache = new Map<OverlayFontWeight, FontTables>();

function u16(buf: Buffer, offset: number): number {
  return buf.readUInt16BE(offset);
}

function i16(buf: Buffer, offset: number): number {
  return buf.readInt16BE(offset);
}

function u32(buf: Buffer, offset: number): number {
  return buf.readUInt32BE(offset);
}

function findTable(buf: Buffer, tag: string): { offset: number; length: number } | null {
  const numTables = u16(buf, 4);
  for (let i = 0; i < numTables; i += 1) {
    const entry = 12 + i * 16;
    const name = buf.toString("ascii", entry, entry + 4);
    if (name === tag) {
      return { offset: u32(buf, entry + 8), length: u32(buf, entry + 12) };
    }
  }
  return null;
}

function parseCmap(buf: Buffer, cmapOffset: number): Map<number, number> {
  const map = new Map<number, number>();
  const numTables = u16(buf, cmapOffset + 2);
  let format4: number | null = null;
  let format12: number | null = null;
  for (let i = 0; i < numTables; i += 1) {
    const rec = cmapOffset + 4 + i * 8;
    const platform = u16(buf, rec);
    const encoding = u16(buf, rec + 2);
    const offset = cmapOffset + u32(buf, rec + 4);
    const format = u16(buf, offset);
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    if (!unicode) continue;
    if (format === 12) format12 = offset;
    if (format === 4 && format4 == null) format4 = offset;
  }
  if (format12 != null) {
    const nGroups = u32(buf, format12 + 12);
    for (let i = 0; i < nGroups; i += 1) {
      const g = format12 + 16 + i * 12;
      const start = u32(buf, g);
      const end = u32(buf, g + 4);
      const startGlyph = u32(buf, g + 8);
      for (let cp = start; cp <= end; cp += 1) {
        map.set(cp, startGlyph + (cp - start));
      }
    }
    return map;
  }
  if (format4 == null) return map;
  const segCount = u16(buf, format4 + 6) / 2;
  const endCodes = format4 + 14;
  const startCodes = endCodes + segCount * 2 + 2;
  const idDeltas = startCodes + segCount * 2;
  const idRangeOffsets = idDeltas + segCount * 2;
  for (let i = 0; i < segCount; i += 1) {
    const end = u16(buf, endCodes + i * 2);
    const start = u16(buf, startCodes + i * 2);
    const delta = i16(buf, idDeltas + i * 2);
    const rangeOffset = u16(buf, idRangeOffsets + i * 2);
    for (let cp = start; cp <= end; cp += 1) {
      if (cp === 0xffff) continue;
      let glyph = 0;
      if (rangeOffset === 0) {
        glyph = (cp + delta) & 0xffff;
      } else {
        const glyphOffset = idRangeOffsets + i * 2 + rangeOffset + (cp - start) * 2;
        const raw = u16(buf, glyphOffset);
        glyph = raw === 0 ? 0 : (raw + delta) & 0xffff;
      }
      map.set(cp, glyph);
    }
  }
  return map;
}

function loadFont(weight: OverlayFontWeight): FontTables {
  const cached = fontCache.get(weight);
  if (cached) return cached;
  const filePath = join(process.cwd(), "assets", FONT_FILES[weight]);
  const buf = readFileSync(filePath);
  const head = findTable(buf, "head");
  const hhea = findTable(buf, "hhea");
  const hmtx = findTable(buf, "hmtx");
  const cmap = findTable(buf, "cmap");
  const maxp = findTable(buf, "maxp");
  if (!head || !hhea || !hmtx || !cmap || !maxp) {
    throw new Error(`Pretendard ${FONT_FILES[weight]} is missing required tables`);
  }
  const unitsPerEm = u16(buf, head.offset + 18);
  const numGlyphs = u16(buf, maxp.offset + 4);
  const numberOfHMetrics = u16(buf, hhea.offset + 34);
  const glyphAdvance = (glyph: number): number => {
    const index = Math.min(glyph, Math.max(0, numberOfHMetrics - 1));
    return u16(buf, hmtx.offset + index * 4);
  };
  const cmapMap = parseCmap(buf, cmap.offset);
  const advances = new Map<number, number>();
  for (const [cp, glyph] of cmapMap) {
    if (glyph < numGlyphs) advances.set(cp, glyphAdvance(glyph));
  }
  const hangul = advances.get("가".codePointAt(0) ?? 0) ?? Math.round(unitsPerEm);
  const tables = { unitsPerEm, advances, fallbackAdvance: hangul };
  fontCache.set(weight, tables);
  return tables;
}

export function measureOverlayText(text: string, fontSize: number, weight: OverlayFontWeight): number {
  const font = loadFont(weight);
  let units = 0;
  for (const char of text) {
    const cp = char.codePointAt(0) ?? 0;
    units += font.advances.get(cp) ?? font.fallbackAdvance;
  }
  return (units * fontSize) / font.unitsPerEm;
}

export function wrapKeepAll(
  text: string,
  maxWidth: number,
  fontSize: number,
  weight: OverlayFontWeight,
): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (!current || measureOverlayText(next, fontSize, weight) <= maxWidth) {
      current = next;
      continue;
    }
    lines.push(current);
    current = word;
  }
  if (current) lines.push(current);
  return lines;
}

export function fitWrappedText(input: {
  text: string;
  maxWidth: number;
  maxLines: number;
  maxSize: number;
  minSize: number;
  weight: OverlayFontWeight;
}): { fontSize: number; lines: string[] } {
  const text = input.text.replace(/\s+/g, " ").trim();
  if (!text) return { fontSize: input.maxSize, lines: [] };
  for (let size = input.maxSize; size >= input.minSize; size -= 1) {
    const lines = wrapKeepAll(text, input.maxWidth - 8, size, input.weight);
    const widest = Math.max(0, ...lines.map((line) => measureOverlayText(line, size, input.weight)));
    if (lines.length <= input.maxLines && widest <= input.maxWidth - 4) {
      return { fontSize: size, lines };
    }
  }
  const lines = wrapKeepAll(text, input.maxWidth, input.minSize, input.weight);
  return { fontSize: input.minSize, lines };
}

const TRAILING_ELLIPSIS_RE = /(?:\.{2,}|…)+$/u;
const TRAILING_PUNCT_RE = /[.。．,，、…]$/u;
const INCOMPLETE_LAST_TOKEN_RE =
  /^(?:은|는|이|가|을|를|의|에|로|와|과|만|도|및|또는|등|위한|대한|관한|통해|따라|수)$/u;
const INCOMPLETE_SUFFIX_RE =
  /(?:하며|하고|되며|되고|으며|면서|거나|지만|는데|으므로|므로|해서|하여|제공하며)$/u;
const DANGLING_MODIFIER_RE = /(?:위치한|해당하는|운영하는|지원하는|게시될|공고될|위한|대한|관한|될|할)$/u;
const ATTACHED_PARTICLE_RE = /(?:으로|에서|에게|부터|까지|을|를|은|는|의|에)$/u;
const PARTICLE_EXCEPTIONS_RE = /(?:마을|가을|겨울|오늘|하늘|하나|어느)$/u;
const AMOUNT_RE = /(?:월\s*)?최대\s*\d[\d,.]*\s*(?:만|천|억)?\s*원|\d[\d,.]*\s*(?:만|천|억)\s*원|\d+\s*매/;

export function stripOverlayEllipsis(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/…+$/u, "")
    .replace(/\.{2,}$/u, ".")
    .replace(/\.…+$/u, ".")
    .trim();
}

export function dedupeHeadingBody(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const restated = clean.match(
    /^(.{4,28}?)\s+((?:신청\s*방법|지원\s*(?:대상|내용|금액)|접수\s*방법)(?:은|는)\s+.+)$/u,
  );
  if (restated?.[1] && restated[2] && /신청|접수|방문|온라인|지원|대상/.test(restated[1])) {
    return restated[2].trim();
  }
  return clean;
}

function stripTrailingPunctuation(text: string): string {
  return text.replace(/[:：·,/\s]+$/g, "").trim();
}

export function isCompleteOverlayPhrase(text: string): boolean {
  const clean = stripTrailingPunctuation(stripOverlayEllipsis(text)).replace(/[.。．!?？]+$/u, "").trim();
  if (clean.length < 2) return false;
  const tokens = clean.split(" ").filter(Boolean);
  const last = tokens.at(-1) ?? "";
  if (INCOMPLETE_LAST_TOKEN_RE.test(last)) return false;
  if (INCOMPLETE_SUFFIX_RE.test(last) || INCOMPLETE_SUFFIX_RE.test(clean)) return false;
  if (DANGLING_MODIFIER_RE.test(last)) return false;
  if (last.length >= 2 && ATTACHED_PARTICLE_RE.test(last) && !PARTICLE_EXCEPTIONS_RE.test(last)) return false;
  if (/(?:될|할|있을)\s*수$/u.test(clean)) return false;
  if (/(?:^|\s)(?:첫째|둘째|셋째|넷째)(?:\s*이상)?$/u.test(clean)) return false;
  return true;
}

function stripAttachedParticle(text: string): string {
  const tokens = text.split(" ").filter(Boolean);
  const last = tokens.at(-1) ?? "";
  if (last.length >= 2 && ATTACHED_PARTICLE_RE.test(last) && !PARTICLE_EXCEPTIONS_RE.test(last)) {
    tokens[tokens.length - 1] = last.replace(ATTACHED_PARTICLE_RE, "");
    return tokens.join(" ").trim();
  }
  return text;
}

function dropIncompleteTail(text: string): string {
  let current = stripTrailingPunctuation(text);
  while (current && !isCompleteOverlayPhrase(current)) {
    const stripped = stripAttachedParticle(current);
    if (stripped !== current && stripped.length >= 2) {
      current = stripped;
      continue;
    }
    const breakAt = Math.max(
      current.lastIndexOf(" "),
      current.lastIndexOf("·"),
      current.lastIndexOf(","),
      current.lastIndexOf("/"),
    );
    if (breakAt < 1) break;
    current = stripTrailingPunctuation(current.slice(0, breakAt));
  }
  return current;
}

function compactAmountPhrase(text: string): string | null {
  const amount = text.match(AMOUNT_RE)?.[0]?.replace(/\s+/g, " ").trim();
  if (!amount) return null;
  if (/지원|지급|받/.test(text)) return `${amount} 지원`;
  return amount;
}

function isSentenceLike(text: string): boolean {
  return /(?:다|요|음|함|됨|임|까)[.。．!?？]?$/u.test(text);
}

function preferCompactFact(original: string, candidate: string, budget: number): string {
  const amount = compactAmountPhrase(original);
  if (
    amount
    && amount.length <= budget
    && isCompleteOverlayPhrase(amount)
    && !isSentenceLike(candidate)
    && (!isCompleteOverlayPhrase(original) || original.length > budget)
  ) {
    return amount;
  }
  return candidate;
}

export function completeOverlayPhrase(text: string, max: number): string {
  const clean = dedupeHeadingBody(stripOverlayEllipsis(text));
  if (!clean) return "";
  const budget = Math.max(1, max);
  if (clean.length <= budget && isCompleteOverlayPhrase(clean)) return clean;
  const role = compactRoleNounPhrase(clean, budget);
  if (role) return role;

  const sentence = firstSentence(clean);
  if (sentence.length <= budget && isCompleteOverlayPhrase(sentence)) return sentence;

  const clause = sentence.split(/,\s+/u)[0]?.trim() ?? "";
  if (clause && clause.length <= budget) {
    const completedClause = dropIncompleteTail(clause);
    if (completedClause.length >= 4 && isCompleteOverlayPhrase(completedClause)) {
      return preferCompactFact(clean, completedClause, budget);
    }
  }

  const window = (sentence.length <= budget ? sentence : sentence.slice(0, budget)).trim();
  const sentenceBreak = Math.max(window.lastIndexOf("다."), window.lastIndexOf("요."));
  if (sentenceBreak >= Math.floor(budget * 0.45)) {
    const marker = window.slice(sentenceBreak).match(/^(다\.|요\.)/)?.[0] ?? "";
    const cut = window.slice(0, sentenceBreak + Math.max(marker.length, 1)).trim();
    if (cut && isCompleteOverlayPhrase(cut)) return cut;
  }

  let cut = window;
  const breakAt = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("·"), cut.lastIndexOf(","), cut.lastIndexOf("/"));
  if (breakAt >= Math.floor(budget * 0.35)) cut = cut.slice(0, breakAt);
  cut = dropIncompleteTail(cut.replace(/\s+(?:첫째|둘째|셋째|넷째)(?:\s*이상)?$/u, ""));
  const amount = compactAmountPhrase(clean);
  if (amount && amount.length <= budget && isCompleteOverlayPhrase(amount) && (!cut || !isSentenceLike(cut))) {
    return amount;
  }
  if (cut && isCompleteOverlayPhrase(cut)) return preferCompactFact(clean, cut, budget);
  return amount || cut || clean.slice(0, budget).trim();
}

function compactRoleNounPhrase(text: string, max: number): string | null {
  const match = text.match(/((?:[가-힣0-9]+(?:특별자치도|특별시|광역시|도|시|군|구)?\s+)?.{0,18}(?:운송\s*)?(?:사업자|수급자|청년|가정|업체|어르신))$/u);
  const phrase = match?.[1]?.trim();
  if (phrase && phrase.length <= max && isCompleteOverlayPhrase(phrase) && phrase.length >= 4) return phrase;
  return null;
}

export function clampWithoutStackedEllipsis(text: string, max: number): string {
  const clean = dedupeHeadingBody(stripOverlayEllipsis(text));
  if (clean.length <= max && isCompleteOverlayPhrase(clean)) return clean;
  const role = compactRoleNounPhrase(clean, max);
  if (role) return role;
  const completed = completeOverlayPhrase(clean, max);
  if (TRAILING_PUNCT_RE.test(completed) || TRAILING_ELLIPSIS_RE.test(completed)) return completed;
  return completed;
}

export function firstSentence(text: string): string {
  const clean = stripOverlayEllipsis(text);
  const match = clean.match(/^(.+?(?:다\.|요\.|까\?|(?<=[가-힣0-9])[.!?。]))(?:\s+|$)/u);
  return (match?.[1] ?? clean).trim();
}

export function shortenToWidth(
  text: string,
  maxWidth: number,
  fontSize: number,
  weight: OverlayFontWeight,
): string {
  const clean = stripOverlayEllipsis(firstSentence(dedupeHeadingBody(text)));
  if (measureOverlayText(clean, fontSize, weight) <= maxWidth && isCompleteOverlayPhrase(clean)) {
    return clean;
  }
  const words = clean.split(" ").filter(Boolean);
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (measureOverlayText(next, fontSize, weight) <= maxWidth) {
      current = next;
      continue;
    }
    break;
  }
  const completed = dropIncompleteTail(current);
  if (completed && measureOverlayText(completed, fontSize, weight) <= maxWidth) return completed;
  const amount = compactAmountPhrase(clean);
  if (amount && measureOverlayText(amount, fontSize, weight) <= maxWidth) return amount;
  return completed || current || words[0] || clean;
}

export function pickHighlight(text: string, candidates: Array<string | null | undefined>): string | undefined {
  for (const candidate of candidates) {
    const value = candidate?.replace(/\s+/g, " ").trim();
    if (value && text.includes(value)) return value;
  }
  const amount = text.match(/(?:월\s*)?최대\s*\d[\d,.]*\s*(?:만|천|억)?\s*원|\d[\d,.]*\s*만\s*원|\d+\s*매/)?.[0];
  return amount;
}

export function splitHighlight(line: string, highlight?: string): Array<{ text: string; highlight: boolean }> {
  if (!highlight || !line.includes(highlight)) return [{ text: line, highlight: false }];
  const index = line.indexOf(highlight);
  const parts: Array<{ text: string; highlight: boolean }> = [];
  if (index > 0) parts.push({ text: line.slice(0, index), highlight: false });
  parts.push({ text: highlight, highlight: true });
  const rest = line.slice(index + highlight.length);
  if (rest) parts.push({ text: rest, highlight: false });
  return parts;
}
