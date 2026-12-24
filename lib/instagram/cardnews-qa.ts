// ============================================================
// Pre-publish card news QA gate
// ============================================================

import { cardFactsOverlap } from "./cardnews-facts";
import { CARDNEWS_PHOTO_CREDIT_RE, ungroundedFactTokens } from "./cardnews-prompt";
import type { CardnewsPlan } from "./cardnews-plan";

export type CardnewsQaInput = {
  plan: CardnewsPlan;
  caption: string;
  threadsText?: string;
  photoFiles: string[];
  sourceText: string;
};

export type CardnewsQaResult = {
  ok: boolean;
  reasons: string[];
};

const CLIP_RE = /…|\.\.\.|⋯|[,，、]$|(?:그리고|또는|및|에서|으로|에게)$/;
const HYPOTHETICAL_RE = /예를\s*들어|예시\s*[:：]|예컨대|가령|이를테면/;
const CREDIT_RE = new RegExp(
  `${CARDNEWS_PHOTO_CREDIT_RE.source}|photo\\s*by|\\bCC0\\b|공공누리|출처\\s*[:：]|wikimedia|unsplash|pexels`,
  "i",
);

function cardText(card: CardnewsPlan["cards"][number]): string {
  return [card.headline, card.subline, card.hero, card.share, card.follow, ...card.lines, ...card.items]
    .filter(Boolean)
    .join("\n");
}

function clipped(text: string): boolean {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .some((line) => CLIP_RE.test(line) || line.length < 2);
}

export function assessCardnewsQa(input: CardnewsQaInput): CardnewsQaResult {
  const reasons: string[] = [];
  if (input.plan.cards.length !== 7) reasons.push("card_count_not_7");
  if (input.photoFiles.length < 7 || input.photoFiles.some((file) => !file.trim())) {
    reasons.push("empty_photo");
  }

  const texts = [
    ...input.plan.cards.map((card) => ({ label: `card_${card.index}`, text: cardText(card) })),
    { label: "caption", text: input.caption },
    ...(input.threadsText ? [{ label: "threads", text: input.threadsText }] : []),
  ];

  for (const row of texts) {
    if (!row.text.trim()) reasons.push(`${row.label}_empty`);
    if (clipped(row.text)) reasons.push(`${row.label}_clipped`);
    if (HYPOTHETICAL_RE.test(row.text)) reasons.push(`${row.label}_hypothetical`);
    if (CREDIT_RE.test(row.text)) reasons.push(`${row.label}_photo_credit`);
    const ungrounded = ungroundedFactTokens(row.text, input.sourceText);
    if (ungrounded.length > 0) reasons.push(`${row.label}_ungrounded_number:${ungrounded[0]}`);
  }

  const applyCard = input.plan.cards[3];
  const summaryCard = input.plan.cards[5];
  if (applyCard && summaryCard) {
    const applyLines = [...applyCard.lines, ...applyCard.items, applyCard.subline].filter(Boolean);
    const summaryLines = [...summaryCard.items, summaryCard.subline].filter(Boolean);
    const summaryHasDistinctFacts = summaryLines.some((line) => /대상|지원/.test(line));
    const overlaps = applyLines.filter((line) => summaryLines.some((other) => cardFactsOverlap(line, other)));
    if (
      applyCard.headline === summaryCard.headline ||
      (applyLines.length > 0 && overlaps.length === applyLines.length && !summaryHasDistinctFacts)
    ) {
      reasons.push("card_4_6_overlap");
    }
  }

  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}
