// ============================================================
// Recent Instagram photo history — reconstruct used stills without a migration
// ============================================================
// blog_posts already stores instagram_published_at. Replaying the same
// deterministic picker over the latest published posts recovers the photo
// filenames those posts used, so the next post can exclude them first.
// ============================================================

import type { SupabaseClient } from "@supabase/supabase-js";
import { CARDNEWS_CARD_COUNT } from "./cardnews-version";
import { cardnewsPhotoFileNames, pickCardnewsPhotos } from "./cardnews-photos";

export const RECENT_INSTAGRAM_PHOTO_POST_LIMIT = 12;

export type RecentPublishedPhotoPost = {
  slug: string;
  title: string;
  category: string | null;
  instagram_published_at?: string | null;
};

export function collectRecentPhotoFiles(
  posts: RecentPublishedPhotoPost[],
  options: { excludeSlug?: string; beforePublishedAt?: string | null } = {},
): string[] {
  const recentPhotoFiles: string[] = [];
  for (const post of posts) {
    if (options.excludeSlug && post.slug === options.excludeSlug) continue;
    if (
      options.beforePublishedAt &&
      post.instagram_published_at &&
      post.instagram_published_at >= options.beforePublishedAt
    ) {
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
  const posts = [...(data ?? [])].reverse();
  return collectRecentPhotoFiles(posts, options);
}
