// ============================================================
// Card news v2 Instagram caption + Threads body
// ============================================================

import { validateCaption } from "../validate-caption";
import { resolveInstagramCardHook } from "./card-hook";
import {
  sanitizeInstagramPolicyDescription,
  sanitizeInstagramPolicyTitle,
} from "./policy-copy";
import { extractOfficialSourceUrl } from "./reel-caption";
import { buildCardnewsPlan } from "./cardnews-plan";
import { resolveCardnewsCta } from "./cardnews-cta";
import { assertNoPhotoCredit } from "./cardnews-prompt";
import { buildCommentDmCta, resolveInstagramCommentKeyword } from "./comment-keyword";

export type CardnewsCopyInput = {
  title: string;
  meta_description: string | null;
  category: string | null;
  tags: string[] | null;
  content?: string | null;
  detailUrl: string;
  slug?: string;
};

const THREADS_LIMIT = 500;

function factLines(input: CardnewsCopyInput): string[] {
  const plan = buildCardnewsPlan({
    slug: input.slug ?? "caption",
    title: input.title,
    content: input.content ?? null,
    meta_description: input.meta_description,
    category: input.category,
    tags: input.tags,
  });
  return plan.cards
    .slice(1, 6)
    .flatMap((card) => [card.hero, ...card.items, card.subline].filter(Boolean) as string[])
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line, index, all) => line.length >= 4 && all.indexOf(line) === index)
    .slice(0, 4);
}

function sourceBlock(input: CardnewsCopyInput): { title: string; meta: string | null; hook: string; sourceUrl: string; facts: string[] } {
  const title = sanitizeInstagramPolicyTitle(input.title);
  const meta = sanitizeInstagramPolicyDescription(input.meta_description);
  const hook = resolveInstagramCardHook({
    title,
    description: meta,
    category: input.category,
  }).label;
  return {
    title,
    meta,
    hook,
    sourceUrl: extractOfficialSourceUrl(input.content, input.detailUrl),
    facts: factLines(input),
  };
}

export function buildCardnewsCaption(input: CardnewsCopyInput): string {
  const { title, meta, hook, sourceUrl, facts } = sourceBlock(input);
  const lines = [
    hook,
    "",
    title,
    "",
    meta?.trim() || "대상·금액·신청 경로를 공식 안내 기준으로 정리했습니다.",
    "",
    ...facts.map((fact) => `✅ ${fact}`),
    "",
    buildCommentDmCta(resolveInstagramCommentKeyword(input)),
    resolveCardnewsCta(input).captionLine,
    "keepioo.com",
    "",
    sourceUrl,
    "",
    resolveCardnewsCta(input).captionLine,
    "keepioo.com",
  ];
  const caption = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  assertNoPhotoCredit(caption, "instagram-caption");
  const titleParts = [...new Set([title, title.slice(0, 28)])].filter(Boolean);
  let checkable = caption;
  for (const part of titleParts) checkable = checkable.split(part).join(" ");
  validateCaption(checkable, { source: "instagram-caption" });
  return caption;
}

export function buildCardnewsThreadsText(input: CardnewsCopyInput): string {
  const { title, meta, hook, sourceUrl, facts } = sourceBlock(input);
  const lines = [
    hook,
    "",
    title,
    "",
    meta?.trim() || "대상과 신청 경로를 공식 안내 기준으로 정리했습니다.",
    "",
    ...facts.map((fact) => `✅ ${fact}`),
    "",
    "카드 7장으로 저장해 두었습니다. @keepioo_official",
    "",
    buildCommentDmCta(resolveInstagramCommentKeyword(input)),
    resolveCardnewsCta(input).captionLine,
    "keepioo.com",
    "",
    sourceUrl,
    "",
    resolveCardnewsCta(input).captionLine,
    "keepioo.com",
  ];
  let text = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length > THREADS_LIMIT) {
    text = [
      hook,
      "",
      title,
      "",
      ...facts.slice(0, 2).map((fact) => `✅ ${fact}`),
      "",
      resolveCardnewsCta(input).captionLine,
      "keepioo.com",
      "",
      sourceUrl,
    ].join("\n");
  }
  assertNoPhotoCredit(text, "threads-caption");
  return text.slice(0, THREADS_LIMIT);
}

export function splitCardnewsThreadsText(text: string, limit = THREADS_LIMIT): { post: string; reply: string | null } {
  if (text.length <= limit) return { post: text, reply: null };
  const blocks = text.split(/\n{2,}/);
  const postBlocks: string[] = [];
  const replyBlocks: string[] = [];
  let used = 0;
  for (const block of blocks) {
    const next = used === 0 ? block.length : used + 2 + block.length;
    if (replyBlocks.length === 0 && next <= limit) {
      postBlocks.push(block);
      used = next;
      continue;
    }
    replyBlocks.push(block);
  }
  if (postBlocks.length === 0) {
    return { post: blocks[0] ?? text.slice(0, limit), reply: blocks.slice(1).join("\n\n") || null };
  }
  return {
    post: postBlocks.join("\n\n"),
    reply: replyBlocks.length > 0 ? replyBlocks.join("\n\n") : null,
  };
}
