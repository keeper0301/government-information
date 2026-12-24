// ============================================================
// Global Instagram publish interval lock (35 minutes)
// ============================================================
// Cron still fires every 15 minutes. This guard skips a new carousel
// when blog_posts (feed or reel) or live IG media is newer than 35 min.
// Live Graph lookup is best-effort: a failed read falls back to DB.
// ============================================================

import type { SupabaseClient } from "@supabase/supabase-js";

export const INSTAGRAM_MIN_PUBLISH_INTERVAL_MS = 35 * 60 * 1000;
const GRAPH = "https://graph.instagram.com/v23.0";

export type PublishIntervalAssessment = {
  locked: boolean;
  lastPublishedAt: string | null;
  source: "db_carousel" | "db_reel" | "live_ig" | null;
  remainingMs: number;
  liveLookup: "ok" | "skipped" | "failed";
};

function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const ts = Date.parse(value);
  return Number.isFinite(ts) ? ts : null;
}

export function remainingIntervalMs(lastPublishedAt: string | null, nowMs = Date.now()): number {
  const ts = parseTime(lastPublishedAt);
  if (ts == null) return 0;
  return Math.max(0, INSTAGRAM_MIN_PUBLISH_INTERVAL_MS - (nowMs - ts));
}

export function isPublishIntervalLocked(lastPublishedAt: string | null, nowMs = Date.now()): boolean {
  return remainingIntervalMs(lastPublishedAt, nowMs) > 0;
}

async function latestColumn(
  admin: SupabaseClient,
  column: "instagram_published_at" | "instagram_reel_published_at",
): Promise<string | null> {
  const { data, error } = await admin
    .from("blog_posts")
    .select(column)
    .not(column, "is", null)
    .order(column, { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const value = data && typeof data === "object" ? (data as Record<string, unknown>)[column] : null;
  return typeof value === "string" ? value : null;
}

export async function loadLatestDbPublishTimes(admin: SupabaseClient): Promise<{
  carouselAt: string | null;
  reelAt: string | null;
}> {
  const [carouselAt, reelAt] = await Promise.all([
    latestColumn(admin, "instagram_published_at"),
    latestColumn(admin, "instagram_reel_published_at"),
  ]);
  return { carouselAt, reelAt };
}

export async function fetchLiveInstagramLatestTimestamp(
  token: string,
  userId: string,
): Promise<string | null> {
  const url = `${GRAPH}/${encodeURIComponent(userId)}/media?fields=id,timestamp&limit=3&access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`live IG media ${res.status}`);
  const json = (await res.json()) as { data?: Array<{ timestamp?: unknown }> };
  const stamps = (json.data ?? [])
    .map((row) => (typeof row.timestamp === "string" ? row.timestamp : null))
    .filter((value): value is string => Boolean(value));
  if (stamps.length === 0) return null;
  return stamps.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
}

function newer(left: string | null, right: string | null): string | null {
  const leftTs = parseTime(left);
  const rightTs = parseTime(right);
  if (leftTs == null) return right;
  if (rightTs == null) return left;
  return rightTs > leftTs ? right : left;
}

export async function assessInstagramPublishInterval(input: {
  admin: SupabaseClient;
  token?: string | null;
  userId?: string | null;
  nowMs?: number;
}): Promise<PublishIntervalAssessment> {
  const nowMs = input.nowMs ?? Date.now();
  const db = await loadLatestDbPublishTimes(input.admin);
  let lastPublishedAt = newer(db.carouselAt, db.reelAt);
  let source: PublishIntervalAssessment["source"] = null;
  if (lastPublishedAt && lastPublishedAt === db.reelAt && lastPublishedAt !== db.carouselAt) {
    source = "db_reel";
  } else if (lastPublishedAt) {
    source = "db_carousel";
  }

  let liveLookup: PublishIntervalAssessment["liveLookup"] = "skipped";
  if (input.token && input.userId) {
    try {
      const liveAt = await fetchLiveInstagramLatestTimestamp(input.token, input.userId);
      liveLookup = "ok";
      const chosen = newer(lastPublishedAt, liveAt);
      if (chosen && chosen === liveAt && chosen !== lastPublishedAt) source = "live_ig";
      lastPublishedAt = chosen;
    } catch {
      liveLookup = "failed";
    }
  }

  const remainingMs = remainingIntervalMs(lastPublishedAt, nowMs);
  return {
    locked: remainingMs > 0,
    lastPublishedAt,
    source,
    remainingMs,
    liveLookup,
  };
}
