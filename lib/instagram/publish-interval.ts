// ============================================================
// Global Instagram publish interval lock
// ============================================================

export const INSTAGRAM_MIN_PUBLISH_INTERVAL_MS = 35 * 60 * 1000;

export function minutesSince(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  return (now - then) / 60_000;
}

export function shouldSkipForPublishInterval(input: {
  lastPublishedAt: string | null | undefined;
  now?: number;
  force?: boolean;
  minIntervalMs?: number;
}): { skip: boolean; elapsedMs: number | null; minIntervalMs: number } {
  const minIntervalMs = input.minIntervalMs ?? INSTAGRAM_MIN_PUBLISH_INTERVAL_MS;
  if (input.force) return { skip: false, elapsedMs: null, minIntervalMs };
  if (!input.lastPublishedAt) return { skip: false, elapsedMs: null, minIntervalMs };
  const then = new Date(input.lastPublishedAt).getTime();
  if (!Number.isFinite(then)) return { skip: false, elapsedMs: null, minIntervalMs };
  const elapsedMs = (input.now ?? Date.now()) - then;
  return { skip: elapsedMs < minIntervalMs, elapsedMs, minIntervalMs };
}
