// ============================================================
// Recent Instagram photo history — reconstruct used stills without a migration
// ============================================================
// blog_posts already stores instagram_published_at. New publishes also record
// plannedPhotoFiles on the existing admin_actions success log. Older posts
// without that log are reconstructed with the production picker that actually
// rendered them, so the next post can exclude those files first.
// ============================================================

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  matchesBusTransitTopic,
  matchesHighwayTollTopic,
  matchesHousingTopic,
} from "../topic-match";
import { CARDNEWS_CARD_COUNT } from "./cardnews-version";
import { cardnewsPhotoFileNames, pickCardnewsPhotos } from "./cardnews-photos";
import { photoFileName } from "./policy-photo-pool";

export const RECENT_INSTAGRAM_PHOTO_POST_LIMIT = 24;

const PHOTO_ROOTS = [
  join(process.cwd(), "public", "images", "news"),
  join("/var/task", "public", "images", "news"),
];

const LEGACY_BLOCKED_PHOTO_RE =
  /tour-guide|vaccination|calculator|dog\.webp|pregnancy|child-blocks|hanbok|jeongeup-market|dongnae|mobile-chat|solar-panels|education-books|hangul/i;

const LEGACY_TOPIC_PHOTOS: Array<{ match: (text: string) => boolean; files: string[] }> = [
  { match: matchesHighwayTollTopic, files: ["hipass.webp", "seoul-city.webp"] },
  { match: matchesBusTransitTopic, files: ["seoul-bus.webp", "seoul-city.webp"] },
  { match: matchesHousingTopic, files: ["housing-apartments.webp", "bukchon.webp", "seoul-city.webp"] },
  { match: (text) => /육아|영유아|아동|출산|보육|가족/.test(text), files: ["school-gate.webp", "housing-apartments.webp", "bukchon.webp"] },
  { match: (text) => /노인|어르신|노년|기초연금|이·미용|이미용/.test(text), files: ["bukchon.webp", "housing-apartments.webp", "sarangchae.webp"] },
  { match: (text) => /교육|학생|학자금|장학|대학/.test(text), files: ["national-library.webp", "busan-campus.webp", "school-gate.webp"] },
  { match: (text) => /소상공|자영|사업자|창업|시장|정책자금|임차료|점포/.test(text), files: ["housing-apartments.webp", "bukchon.webp", "seoul-city.webp"] },
  { match: (text) => /농업|농촌|어촌|귀농/.test(text), files: ["rural-trip.webp", "gongsanseong.webp"] },
  { match: (text) => /문화|궁|한옥|관광/.test(text), files: ["deoksugung.webp", "bukchon.webp", "bulguksa.webp", "palace-museum.webp"] },
  { match: (text) => /청년|청소년/.test(text), files: ["busan-campus.webp", "seoul-city.webp", "housing-apartments.webp"] },
  { match: (text) => /\bAI\b|인공지능|생성형/.test(text), files: ["national-library.webp", "busan-campus.webp", "seoul-city.webp"] },
];

const LEGACY_DEFAULT_FILES = [
  "seoul-city.webp",
  "bukchon.webp",
  "housing-apartments.webp",
  "sarangchae.webp",
];

export type RecentPublishedPhotoPost = {
  slug: string;
  title: string;
  category: string | null;
  instagram_published_at?: string | null;
  photoFiles?: string[] | null;
};

function resolveLegacyPhoto(file: string): string | null {
  if (LEGACY_BLOCKED_PHOTO_RE.test(file)) return null;
  for (const root of PHOTO_ROOTS) {
    if (existsSync(join(root, file))) return file;
  }
  return null;
}

export function pickLegacyPublishedPhotoFiles(input: {
  title: string;
  category: string | null;
  count?: number;
}): string[] {
  const haystack = `${input.category ?? ""} ${input.title}`;
  const highway = matchesHighwayTollTopic(haystack);
  const bus = matchesBusTransitTopic(haystack);
  const matched = LEGACY_TOPIC_PHOTOS.find((entry) => entry.match(haystack));
  const pool = matched?.files ?? LEGACY_DEFAULT_FILES;
  const unique: string[] = [];
  for (const file of pool) {
    if (!highway && /hipass/.test(file)) continue;
    if (!bus && /seoul-bus/.test(file)) continue;
    const resolved = resolveLegacyPhoto(file);
    if (!resolved) continue;
    if (unique.includes(resolved)) continue;
    unique.push(resolved);
  }
  if (unique.length === 0) return [];
  const count = Math.max(1, input.count ?? CARDNEWS_CARD_COUNT);
  const photos: string[] = [];
  while (photos.length < count) {
    photos.push(unique[photos.length % unique.length]);
  }
  return photos;
}

function storedPhotoFiles(files: string[] | null | undefined): string[] | null {
  if (!files || files.length === 0) return null;
  return files.map((file) => photoFileName(file)).filter(Boolean);
}

export function photoFilesBySlugFromPublishActions(
  rows: Array<{ details?: unknown }>,
): Map<string, string[]> {
  const bySlug = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.details || typeof row.details !== "object") continue;
    const details = row.details as { slug?: unknown; plannedPhotoFiles?: unknown };
    if (typeof details.slug !== "string" || !details.slug) continue;
    if (!Array.isArray(details.plannedPhotoFiles)) continue;
    const files = details.plannedPhotoFiles.filter((file): file is string => typeof file === "string" && file.length > 0);
    if (files.length === 0 || bySlug.has(details.slug)) continue;
    bySlug.set(details.slug, files.map((file) => photoFileName(file)));
  }
  return bySlug;
}

export function collectRecentPhotoFiles(
  posts: RecentPublishedPhotoPost[],
  options: { excludeSlug?: string; beforePublishedAt?: string | null } = {},
): string[] {
  const recentPhotoFiles: string[] = [];
  let seenStoredHistory = false;
  for (const post of posts) {
    if (options.excludeSlug && post.slug === options.excludeSlug) continue;
    if (
      options.beforePublishedAt &&
      post.instagram_published_at &&
      post.instagram_published_at >= options.beforePublishedAt
    ) {
      continue;
    }
    const stored = storedPhotoFiles(post.photoFiles);
    if (stored) {
      seenStoredHistory = true;
      recentPhotoFiles.push(...stored);
      continue;
    }
    if (!seenStoredHistory) {
      recentPhotoFiles.push(...pickLegacyPublishedPhotoFiles({
        title: post.title,
        category: post.category,
        count: CARDNEWS_CARD_COUNT,
      }));
      continue;
    }
    const photos = pickCardnewsPhotos({
      title: post.title,
      category: post.category,
      slug: post.slug,
      recentPhotoFiles,
      count: CARDNEWS_CARD_COUNT,
    });
    recentPhotoFiles.push(...cardnewsPhotoFileNames(photos));
  }
  return recentPhotoFiles;
}

export async function loadRecentPublishedPhotoFiles(
  client: SupabaseClient,
  options: { excludeSlug?: string; beforePublishedAt?: string | null } = {},
): Promise<string[]> {
  const { data, error } = await client
    .from("blog_posts")
    .select("slug, title, category, instagram_published_at")
    .not("instagram_published_at", "is", null)
    .order("instagram_published_at", { ascending: false })
    .limit(RECENT_INSTAGRAM_PHOTO_POST_LIMIT);
  if (error) {
    throw new Error(error.message);
  }
  const posts = [...(data ?? [])].reverse() as RecentPublishedPhotoPost[];
  const { data: actions, error: actionError } = await client
    .from("admin_actions")
    .select("details, created_at")
    .eq("action", "instagram_publish_success")
    .order("created_at", { ascending: false })
    .limit(RECENT_INSTAGRAM_PHOTO_POST_LIMIT * 2);
  const storedBySlug = actionError ? new Map<string, string[]>() : photoFilesBySlugFromPublishActions(actions ?? []);
  return collectRecentPhotoFiles(
    posts.map((post) => ({
      ...post,
      photoFiles: storedBySlug.get(post.slug) ?? post.photoFiles ?? null,
    })),
    options,
  );
}
