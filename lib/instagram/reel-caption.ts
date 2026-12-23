// ============================================================
// Instagram Reels caption — Policy Reels v2
// ============================================================
// One-line hook, blank-line paragraphs, emoji key-fact bullets, official
// source URL alone on the last line. Photo credits never appear.
// ============================================================

import { validateCaption } from "../validate-caption";
import { resolveInstagramCardHook } from "./card-hook";
import {
  sanitizeInstagramPolicyDescription,
  sanitizeInstagramPolicyTitle,
} from "./policy-copy";
import { buildReelVideoPlan, type ReelVideoPostInput } from "./reel-video-plan";

export type ReelCaptionInput = {
  title: string;
  meta_description: string | null;
  category: string | null;
  tags: string[] | null;
  content?: string | null;
  detailUrl: string;
};

const OFFICIAL_HOST_RE = /(^|\.)((go|gov|or|re)\.kr|korea\.kr|gov\.kr)$/i;
const PHOTO_CREDIT_RE = /사진\s*(출처|제공)|photo\s*credit|unsplash|pexels|wikimedia|자료사진/i;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function extractOfficialSourceUrl(content: string | null | undefined, fallback: string): string {
  const text = decodeHtmlEntities(content ?? "");
  const matches = text.match(/https:\/\/[^\s"'<>)\]]+/g) ?? [];
  for (const raw of matches) {
    try {
      const url = new URL(raw.replace(/[.,;]+$/, ""));
      if (url.protocol !== "https:") continue;
      if (OFFICIAL_HOST_RE.test(url.hostname) || url.hostname.endsWith(".go.kr")) return url.toString();
    } catch {
      // skip malformed URLs in article bodies
    }
  }
  return fallback;
}

function factLines(post: ReelVideoPostInput): string[] {
  const plan = buildReelVideoPlan(post);
  return plan.slides
    .slice(1, -1)
    .flatMap((slide) => slide.body.split("\n"))
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 4)
    .slice(0, 4);
}

export function buildInstagramReelCaption(input: ReelCaptionInput): string {
  const title = sanitizeInstagramPolicyTitle(input.title);
  const meta = sanitizeInstagramPolicyDescription(input.meta_description);
  const hook = resolveInstagramCardHook({
    title,
    description: meta,
    category: input.category,
  });
  const sourceUrl = extractOfficialSourceUrl(input.content, input.detailUrl);
  const facts = factLines({
    title: input.title,
    content: input.content ?? null,
    meta_description: input.meta_description,
    category: input.category,
    slug: "caption",
  });

  const lines = [
    hook.label,
    "",
    title,
    "",
    meta?.trim() || "대상·금액·신청 경로를 공식 안내 기준으로 정리했습니다.",
    "",
    ...facts.map((fact) => `✅ ${fact}`),
    "",
    sourceUrl,
  ];

  const caption = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (PHOTO_CREDIT_RE.test(caption)) {
    throw new Error("reel caption must not include photo credits");
  }
  const titleParts = [...new Set([title, title.slice(0, 28)])].filter(Boolean);
  let checkable = caption;
  for (const part of titleParts) checkable = checkable.split(part).join(" ");
  validateCaption(checkable, { source: "instagram-reel-caption" });
  return caption;
}
