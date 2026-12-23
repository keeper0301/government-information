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

export function stripOverlayEllipsis(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/…+$/u, "")
    .replace(/\.{2,}$/u, ".")
    .replace(/\.…+$/u, ".")
    .trim();
}

export function clampWithoutStackedEllipsis(text: string, max: number): string {
  const clean = stripOverlayEllipsis(text);
  if (clean.length <= max) return clean;
  const budget = Math.max(1, max);
  let cut = clean.slice(0, budget);
  const sentenceBreak = Math.max(
    cut.lastIndexOf("다."),
    cut.lastIndexOf("요."),
    cut.lastIndexOf(". "),
    cut.lastIndexOf("! "),
    cut.lastIndexOf("? "),
  );
  if (sentenceBreak >= Math.floor(max * 0.45)) {
    const marker = cut.slice(sentenceBreak).match(/^(다\.|요\.|\.|!|\?)/)?.[0] ?? "";
    cut = cut.slice(0, sentenceBreak + Math.max(marker.length, 1));
  } else {
    const breakAt = Math.max(
      cut.lastIndexOf(" "),
      cut.lastIndexOf("·"),
      cut.lastIndexOf(","),
      cut.lastIndexOf("/"),
    );
    if (breakAt >= Math.floor(max * 0.4)) cut = cut.slice(0, breakAt);
  }
  cut = cut
    .replace(/[:：·,/\s]+$/g, "")
    .replace(/\s+(?:첫째|둘째|셋째|넷째)(?:\s*이상)?$/u, "")
    .replace(/\s+[은는이가을를의에로와과만도]$/u, "")
    .trim();
  if (!cut) cut = clean.slice(0, budget).trim();
  if (TRAILING_PUNCT_RE.test(cut) || TRAILING_ELLIPSIS_RE.test(cut)) return cut;
  return cut;
}

export function firstSentence(text: string): string {
  const clean = stripOverlayEllipsis(text);
  const match = clean.match(/^(.+?(?:다\.|요\.|[.!?。]))(?:\s+|$)/u);
  return (match?.[1] ?? clean).trim();
}

export function shortenToWidth(
  text: string,
  maxWidth: number,
  fontSize: number,
  weight: OverlayFontWeight,
): string {
  const clean = stripOverlayEllipsis(firstSentence(text));
  if (measureOverlayText(clean, fontSize, weight) <= maxWidth) return clean;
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
  return current || words[0] || clean;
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
