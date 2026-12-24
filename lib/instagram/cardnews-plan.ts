// ============================================================
// Card news v2 plan — 7 standalone Korean cards from official facts
// ============================================================

import { resolveCoverAbHook, type CoverHookVariant } from "./cover-ab";
import { resolveCardnewsCta } from "./cardnews-cta";
import { sanitizeInstagramPolicyCopy } from "./policy-copy";
import { type ReelVideoPostInput } from "./reel-video-plan";
import { CARDNEWS_CARD_COUNT, CARDNEWS_RENDER_VERSION } from "./cardnews-version";
import {
  clampCardText,
  compactCardFact,
  cardFactsOverlap,
  extractCardnewsFacts,
  isNonFactCardText,
  pickCardnewsHero,
  stripCardLabel,
} from "./cardnews-facts";
import {
  completeOverlayPhrase,
  firstSentence,
  isCompleteOverlayPhrase,
  pickHighlight,
  shortenToWidth,
  stripOverlayEllipsis,
} from "./overlay-text";

export type CardnewsLayout = "cover" | "metric" | "checklist" | "point" | "outro";

export type CardnewsPostInput = ReelVideoPostInput & {
  tags?: string[] | null;
};

export type CardnewsCard = {
  index: number;
  layout: CardnewsLayout;
  eyebrow: string;
  tag: string;
  headline: string;
  subline: string;
  title?: string;
  hero?: string;
  hl?: string;
  lines: string[];
  items: string[];
  cue?: string;
  share?: string;
  follow?: string;
};

export type CardnewsPlan = {
  version: typeof CARDNEWS_RENDER_VERSION;
  briefingLabel: string;
  accent: string;
  coverVariant: CoverHookVariant;
  coverHookLabel: string;
  cards: CardnewsCard[];
};

const GOLD = "#FFD54F";
const CORAL = "#FF7A6E";
const HELPLINE_RE = /\b(1350|1357|1533-0100|132)\b/g;

const CUES = [
  "다음 · 핵심 지원 →",
  "다음 · 대상·조건 →",
  "다음 · 신청 방법 →",
  "다음 · 주의사항 →",
  "다음 · 저장 요약 →",
  "다음 · 저장·공유 →",
] as const;

export function isAiBriefing(category: string | null | undefined, title: string): boolean {
  return /(?:^|\s)AI(?:\s|$)|인공지능|생성형/.test(`${category ?? ""} ${title}`);
}

export function briefingAccent(category: string | null | undefined, title: string): { label: string; accent: string } {
  if (isAiBriefing(category, title)) {
    return { label: "keepioo AI 브리핑", accent: CORAL };
  }
  return { label: "keepioo 정책 브리핑", accent: GOLD };
}

function helplinesFrom(text: string): string[] {
  return [...new Set(text.match(HELPLINE_RE) ?? [])];
}

function cleanFact(text: string | undefined, fallback: string): string {
  const clean = text ? stripOverlayEllipsis(stripCardLabel(text)) : "";
  if (!clean || isNonFactCardText(clean)) return fallback;
  const sentence = firstSentence(clean);
  return isCompleteOverlayPhrase(sentence) ? sentence : completeOverlayPhrase(sentence, Math.max(sentence.length, 24));
}

function cardItems(items: string[], fallback: string, max = 4, limit = 72): string[] {
  const usable = items
    .map((item) => cleanFact(item, ""))
    .filter((item) => item && !isNonFactCardText(item))
    .map((item) => compactCardFact(item, limit))
    .filter((item) => item && isCompleteOverlayPhrase(item));
  const unique: string[] = [];
  for (const item of usable) {
    if (!unique.some((seen) => cardFactsOverlap(seen, item))) {
      unique.push(item);
    }
  }
  return (unique.length > 0 ? unique : [fallback]).slice(0, max);
}

export function normalizeCardPhrase(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export function sameCardPhrase(left: string | undefined, right: string | undefined): boolean {
  if (!left || !right) return false;
  const a = normalizeCardPhrase(left);
  const b = normalizeCardPhrase(right);
  return a.length > 0 && a === b;
}

export function uniqueCardPhrases(items: string[]): string[] {
  const unique: string[] = [];
  for (const item of items) {
    const clean = item.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    if (unique.some((seen) => sameCardPhrase(seen, clean))) continue;
    unique.push(clean);
  }
  return unique;
}

function dedupeConsecutivePhrases(items: string[]): string[] {
  const unique: string[] = [];
  for (const item of items) {
    const clean = item.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    if (unique.length > 0 && sameCardPhrase(unique[unique.length - 1], clean)) continue;
    unique.push(clean);
  }
  return unique;
}

function dropLeadingHeadingEcho(items: string[], heading: string | undefined, keepLast: boolean): string[] {
  if (!heading || items.length === 0) return items;
  if (!sameCardPhrase(items[0], heading)) return items;
  if (items.length === 1 && keepLast) return items;
  return items.slice(1);
}

function visibleCardHeadings(card: CardnewsCard): string[] {
  if (card.layout === "metric") {
    return [card.hero, card.title ?? card.headline].filter((value): value is string => Boolean(value));
  }
  if (card.layout === "checklist") {
    return [card.title ?? card.headline];
  }
  if (card.layout === "point") {
    return [card.headline];
  }
  return [];
}

export function renderedCardPhrases(card: CardnewsCard): string[] {
  if (card.layout === "cover") {
    return [card.tag, card.headline, card.subline].filter((value) => value.trim());
  }
  if (card.layout === "metric") {
    return [card.tag, card.hero ?? "", card.title ?? card.headline, ...card.lines.slice(0, 2)]
      .map((value) => value.trim())
      .filter(Boolean);
  }
  if (card.layout === "checklist") {
    return [card.tag, card.title ?? card.headline, ...card.items.slice(0, 4)]
      .map((value) => value.trim())
      .filter(Boolean);
  }
  if (card.layout === "outro") {
    return [card.tag, card.headline, card.share ?? card.subline, card.follow ?? ""]
      .map((value) => value.trim())
      .filter(Boolean);
  }
  return [card.tag, card.headline, ...card.lines.slice(0, 3)]
    .map((value) => value.trim())
    .filter(Boolean);
}

function sanitizeBodyCard(card: CardnewsCard): CardnewsCard {
  if (card.index < 2 || card.index > 6) return card;
  const headings = visibleCardHeadings(card);
  const heading = headings.at(-1);
  const keepLast = card.layout !== "metric";
  const lines = dropLeadingHeadingEcho(dedupeConsecutivePhrases(card.lines), heading, keepLast);
  const items = dropLeadingHeadingEcho(dedupeConsecutivePhrases(card.items), heading, keepLast);
  const subline = card.layout === "metric"
    ? (lines[0] ?? card.subline)
    : card.subline && heading && sameCardPhrase(card.subline, heading) && lines[0]
      ? lines[0]
      : card.subline;
  return { ...card, lines, items, subline };
}

function summaryValue(kind: "대상" | "지원" | "신청" | "기간", value: string | undefined, fallback: string, hero?: string): string {
  if (kind === "지원" && hero) return hero;
  const clean = cleanFact(value, "");
  if (!clean) return fallback;
  const withoutDup = clean
    .replace(new RegExp(`^${kind}\\s*방법은\\s*`), "")
    .replace(new RegExp(`^${kind}\\s+`), "")
    .trim();
  if (kind === "신청") {
    const method = withoutDup.match(/온라인\s*(?:접수|신청)?\s*또는\s*방문\s*(?:접수|신청)|방문\s*신청|온라인\s*(?:신청|접수)|주민센터|행정복지센터|비즈정보[^,]*/)?.[0];
    if (method && !/공지되지|공식\s*공고/.test(withoutDup)) {
      return completeOverlayPhrase(method.replace(/신청 방법은\s*/, ""), 36);
    }
  }
  return compactCardFact(withoutDup, 56);
}

function summaryItem(label: string, value: string | undefined, fallback: string, hero?: string): string {
  return `${label} ${summaryValue(label as "대상" | "지원" | "신청" | "기간", value, fallback, hero)}`;
}

function coverTag(category: string): string {
  const clean = category.replace(/\s+/g, " ").trim();
  return clean.length > 0 && clean.length <= 12 ? clean : "정책 지원";
}

export function buildCardnewsPlan(post: CardnewsPostInput): CardnewsPlan {
  const display = sanitizeInstagramPolicyCopy({
    title: post.title,
    meta_description: post.meta_description,
  });
  const category = post.category ?? "정책";
  const { label: briefingLabel, accent } = briefingAccent(category, display.title);
  const coverAb = resolveCoverAbHook({
    slug: post.slug,
    title: display.title,
    description: display.meta_description,
    category,
  });
  const facts = extractCardnewsFacts({
    title: display.title,
    content: post.content,
    meta_description: display.meta_description,
  });
  const eligibility = facts.eligibility;
  const benefits = facts.benefits;
  const apply = facts.apply;
  const sourceText = [display.title, display.meta_description, post.content].filter(Boolean).join("\n");
  const hero = pickCardnewsHero(benefits, [display.meta_description, display.title]);
  const helplines = helplinesFrom(sourceText);
  const period = apply.find((item) => /마감|기간|상시|분기/.test(item));
  const summaryItems = [
    summaryItem("대상", eligibility[0], "공식 안내에서 확인"),
    summaryItem("지원", benefits[0] ?? hero, "공식 안내에서 확인", hero),
    summaryItem("신청", apply[0], "공식 안내에서 확인"),
    period ? summaryItem("기간", period, "공식 공고 기준") : null,
  ].filter((item): item is string => Boolean(item));
  const caveatLines = [
    "실제 자격·금액은 지역·소득·마감에 따라 달라질 수 있음",
    period ?? "신청 기간과 마감은 공식 공고 기준",
    helplines.length > 0 ? `공식 문의 ${helplines.join(" · ")}` : "최종 조건은 공식 신청처에서 확인",
  ];
  const metricTitle = hero ? "지원 규모" : "무엇이 달라지나";
  const metricSource = benefits.filter((item) => item !== display.title);
  const metricLines = uniqueCardPhrases(
    cardItems(metricSource, cleanFact(display.meta_description ?? display.title, "공식 지원 내용"), 2, 48)
      .map((line) => shortenToWidth(hero && (line.includes(hero) || /최대\s*\d/.test(line)) ? `${hero} 지원` : line, 920, 34, 500))
      .map((line) => (isCompleteOverlayPhrase(line) ? line : compactCardFact(line, 28))),
  );
  const applyLines = cardItems(apply, "공식 누리집 또는 주민센터 등 안내된 접수처", 3, 64);
  const coverHeadline = stripOverlayEllipsis(display.title);
  const cta = resolveCardnewsCta({ title: display.title, category, tags: post.tags });
  const pointApplyHeadline = "어디서 신청하나";
  const pointCaveatHeadline = "신청 전에 볼 점";

  const cards: CardnewsCard[] = [
    {
      index: 1,
      layout: "cover",
      eyebrow: briefingLabel,
      tag: coverTag(category),
      headline: coverHeadline,
      subline: coverAb.label,
      hl: pickHighlight(coverHeadline, [hero, coverHeadline.match(/\d[\d,.]*\s*만\s*원/)?.[0], category]),
      lines: [],
      items: [],
      cue: CUES[0],
    },
    {
      index: 2,
      layout: "metric",
      eyebrow: "핵심 지원",
      tag: "핵심 지원",
      headline: metricTitle,
      title: metricTitle,
      subline: metricLines[0] ?? metricTitle,
      hero: hero ?? clampCardText(metricLines[0] ?? "공식 지원", 16),
      lines: metricLines,
      items: metricLines,
      cue: CUES[1],
    },
    {
      index: 3,
      layout: "checklist",
      eyebrow: "대상·조건",
      tag: "대상·조건",
      headline: "누가 해당하나",
      title: "누가 해당하나",
      subline: "",
      lines: [],
      items: cardItems(eligibility, "대상 조건은 공식 안내에서 확인"),
      cue: CUES[2],
    },
    {
      index: 4,
      layout: "point",
      eyebrow: "신청 방법",
      tag: "신청 방법",
      headline: pointApplyHeadline,
      subline: applyLines[0] ?? "공식 안내의 접수 경로를 확인하세요.",
      hl: pickHighlight(pointApplyHeadline, ["신청"]),
      lines: applyLines.length >= 2 ? applyLines : [...applyLines, "공식 안내의 접수 경로를 확인하세요."].slice(0, 3),
      items: applyLines,
      cue: CUES[3],
    },
    {
      index: 5,
      layout: "point",
      eyebrow: "주의사항",
      tag: "주의사항",
      headline: pointCaveatHeadline,
      subline: caveatLines[0],
      hl: pickHighlight(pointCaveatHeadline, ["신청"]),
      lines: caveatLines,
      items: caveatLines,
      cue: CUES[4],
    },
    {
      index: 6,
      layout: "checklist",
      eyebrow: "저장 요약",
      tag: "저장 요약",
      headline: "한눈에 다시 보기",
      title: "한눈에 다시 보기",
      subline: "",
      lines: [],
      items: summaryItems.slice(0, 4),
      cue: CUES[5],
    },
    {
      index: 7,
      layout: "outro",
      eyebrow: "저장 · 공유",
      tag: "저장 · 공유",
      headline: "저장하고 필요할 때 다시 보세요",
      subline: cta.cardLine,
      share: cta.cardLine,
      follow: `@keepioo_official · ${cta.site}`,
      lines: [],
      items: ["저장", cta.cardLine, `@keepioo_official · ${cta.site}`],
    },
  ];

  if (cards.length !== CARDNEWS_CARD_COUNT) {
    throw new Error("card news plan must contain 7 cards");
  }
  return {
    version: CARDNEWS_RENDER_VERSION,
    briefingLabel,
    accent,
    coverVariant: coverAb.variant,
    coverHookLabel: coverAb.label,
    cards: cards.map(sanitizeBodyCard),
  };
}
