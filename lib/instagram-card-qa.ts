// ============================================================
// Pre-publish card news QA gate
// ============================================================
// Validates the 7 rendered card texts before Instagram publish.
// Failures skip the candidate and log reasons; they do not throw
// into the cron publisher.
// ============================================================

import {
  buildCardnewsPlan,
  renderedCardPhrases,
  sameCardPhrase,
  type CardnewsCard,
  type CardnewsPlan,
  type CardnewsPostInput,
} from "./instagram/cardnews-plan";
import { cardFactsOverlap } from "./instagram/cardnews-facts";
import { fitWrappedText } from "./instagram/overlay-text";
import { buildInstagramCaption } from "./instagram/caption";
import { CARDNEWS_CARD_COUNT } from "./instagram/cardnews-version";

export type InstagramCardQaReason =
  | "forbidden_photo_credit"
  | "forbidden_example_or_unverified"
  | "card_4_6_duplicate"
  | "card_consecutive_duplicate"
  | "text_overflow_risk"
  | "card_count_mismatch"
  | "caption_photo_credit"
  | "caption_invalid";

export type InstagramCardQaResult = {
  ok: boolean;
  reasons: InstagramCardQaReason[];
  details: string[];
  plan: CardnewsPlan;
  caption: string;
};

const PHOTO_CREDIT_RE =
  /출처\s*[:：]|사진\s*[:：]|사진\s*(출처|제공)|photo\s*credit|unsplash|pixabay|pexels|자료사진/i;
const EXAMPLE_OR_UNVERIFIED_RE =
  /예를\s*들어|예컨대|가령|이를테면|예시\s*[:：]|예시입니다|미확인|확인되지\s*않|추정입니다|\(예상\)|아마도\s/;
const ELLIPSIS_RE = /(?:\.{3,}|…)/;
const SUMMARY_PREFIX_RE = /^(대상|지원|신청|기간)\s+/;

const MAX_TEXT_WIDTH = 920;
const CHECK_TEXT_WIDTH = 862;

function cardVisibleTexts(card: CardnewsCard): string[] {
  return [
    card.eyebrow,
    card.tag,
    card.headline,
    card.subline,
    card.title,
    card.hero,
    card.cue,
    card.share,
    card.follow,
    ...card.lines,
    ...card.items,
  ].filter((value): value is string => Boolean(value && value.trim()));
}

function overflowed(text: string, maxWidth: number, maxLines: number, maxSize: number, minSize: number, weight: 500 | 600 | 700 | 800): boolean {
  const fitted = fitWrappedText({ text, maxWidth, maxLines, maxSize, minSize, weight });
  if (fitted.lines.length > maxLines) return true;
  return fitted.lines.some((line) => line.length === 0);
}

function cardOverflowReasons(card: CardnewsCard): string[] {
  const hits: string[] = [];
  const texts = cardVisibleTexts(card);
  if (texts.some((text) => ELLIPSIS_RE.test(text))) {
    hits.push(`card ${card.index} ellipsis`);
  }

  if (card.layout === "cover") {
    if (overflowed(card.headline, MAX_TEXT_WIDTH, 2, 92, 70, 800)) hits.push(`card ${card.index} cover headline`);
    if (card.subline && overflowed(card.subline, MAX_TEXT_WIDTH, 1, 36, 36, 500)) hits.push(`card ${card.index} cover subline`);
  } else if (card.layout === "metric") {
    if (overflowed(card.hero ?? card.headline, MAX_TEXT_WIDTH, 1, 128, 92, 800)) hits.push(`card ${card.index} metric hero`);
    if (overflowed(card.title ?? card.headline, MAX_TEXT_WIDTH, 1, 50, 40, 700)) hits.push(`card ${card.index} metric title`);
    for (const line of card.lines.slice(0, 2)) {
      if (overflowed(line, MAX_TEXT_WIDTH, 1, 34, 34, 500)) hits.push(`card ${card.index} metric line`);
    }
  } else if (card.layout === "checklist") {
    if (overflowed(card.title ?? card.headline, MAX_TEXT_WIDTH, 2, 62, 50, 800)) hits.push(`card ${card.index} checklist title`);
    if (card.items.length > 4) hits.push(`card ${card.index} checklist items>${4}`);
    for (const item of card.items.slice(0, 4)) {
      if (overflowed(item, CHECK_TEXT_WIDTH, 2, 36, 28, 600)) hits.push(`card ${card.index} checklist item`);
    }
  } else if (card.layout === "outro") {
    if (overflowed(card.headline, MAX_TEXT_WIDTH, 2, 70, 56, 800)) hits.push(`card ${card.index} outro headline`);
  } else {
    if (overflowed(card.headline, MAX_TEXT_WIDTH, 2, 72, 56, 800)) hits.push(`card ${card.index} point headline`);
    for (const line of card.lines.slice(0, 3)) {
      if (overflowed(line, MAX_TEXT_WIDTH, 2, 36, 36, 500)) hits.push(`card ${card.index} point line`);
    }
  }
  return hits;
}

function normalizeSummaryFact(text: string): string {
  return text.replace(SUMMARY_PREFIX_RE, "").replace(/\s+/g, " ").trim();
}

export function cardHasConsecutiveDuplicatePhrases(card: CardnewsCard): boolean {
  const phrases = renderedCardPhrases(card);
  for (let index = 1; index < phrases.length; index += 1) {
    if (sameCardPhrase(phrases[index - 1], phrases[index])) return true;
  }
  return false;
}

export function cardsFourAndSixDuplicate(plan: CardnewsPlan): boolean {
  const card4 = plan.cards[3];
  const card6 = plan.cards[5];
  if (!card4 || !card6) return false;
  if (card4.headline && card4.headline === card6.headline) return true;

  const applyFacts = [...card4.items, ...card4.lines, card4.subline]
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter((item) => item.length >= 6);
  const summaryFacts = card6.items.map(normalizeSummaryFact).filter((item) => item.length >= 6);

  let overlaps = 0;
  const seen = new Set<string>();
  for (const apply of applyFacts) {
    if (seen.has(apply)) continue;
    seen.add(apply);
    if (summaryFacts.some((summary) => cardFactsOverlap(apply, summary) && apply.length >= 10 && summary.length >= 10)) {
      overlaps += 1;
    }
  }
  // Card 6 is a compact recap, so one apply-method echo is expected.
  // Two or more long apply facts copied onto card 6 is duplicate content.
  return overlaps >= 2;
}

export function assessInstagramCardQa(
  post: CardnewsPostInput & {
    detailUrl?: string;
    tags?: string[] | null;
  },
): InstagramCardQaResult {
  const plan = buildCardnewsPlan(post);
  let caption = "";
  let captionError: string | null = null;
  try {
    caption = buildInstagramCaption({
      title: post.title,
      meta_description: post.meta_description ?? null,
      category: post.category ?? null,
      tags: post.tags ?? null,
      content: post.content ?? null,
      slug: post.slug,
      detailUrl: post.detailUrl ?? `https://www.keepioo.com/blog/${post.slug}`,
    });
  } catch (error) {
    caption = "";
    captionError = error instanceof Error ? error.message.slice(0, 180) : "caption_invalid";
  }

  const reasons = new Set<InstagramCardQaReason>();
  const details: string[] = [];
  if (!caption) {
    reasons.add("caption_invalid");
    details.push(captionError ?? "caption_invalid");
  }

  if (plan.cards.length !== CARDNEWS_CARD_COUNT) {
    reasons.add("card_count_mismatch");
    details.push(`expected ${CARDNEWS_CARD_COUNT} cards, got ${plan.cards.length}`);
  }

  for (const card of plan.cards) {
    for (const text of cardVisibleTexts(card)) {
      if (PHOTO_CREDIT_RE.test(text)) {
        reasons.add("forbidden_photo_credit");
        details.push(`card ${card.index}: ${text.slice(0, 80)}`);
      }
      if (EXAMPLE_OR_UNVERIFIED_RE.test(text)) {
        reasons.add("forbidden_example_or_unverified");
        details.push(`card ${card.index}: ${text.slice(0, 80)}`);
      }
    }
    const overflow = cardOverflowReasons(card);
    if (overflow.length > 0) {
      reasons.add("text_overflow_risk");
      details.push(...overflow);
    }
    if (cardHasConsecutiveDuplicatePhrases(card)) {
      reasons.add("card_consecutive_duplicate");
      details.push(`card ${card.index} repeats the same phrase on consecutive lines`);
    }
  }

  if (PHOTO_CREDIT_RE.test(caption)) {
    reasons.add("caption_photo_credit");
    details.push("caption contains photo credit");
  }

  if (cardsFourAndSixDuplicate(plan)) {
    reasons.add("card_4_6_duplicate");
    details.push("card 4 apply copy repeats on card 6");
  }

  return {
    ok: reasons.size === 0,
    reasons: [...reasons],
    details: details.slice(0, 12),
    plan,
    caption,
  };
}
