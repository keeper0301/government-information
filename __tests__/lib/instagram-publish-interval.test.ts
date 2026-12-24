import { describe, expect, it } from "vitest";
import {
  INSTAGRAM_MIN_PUBLISH_INTERVAL_MS,
  isPublishIntervalLocked,
  remainingIntervalMs,
} from "@/lib/instagram/publish-interval";

describe("instagram publish interval", () => {
  it("locks when the last post is inside 35 minutes", () => {
    const now = Date.parse("2026-12-24T06:00:00.000Z");
    const recent = new Date(now - 20 * 60 * 1000).toISOString();
    expect(isPublishIntervalLocked(recent, now)).toBe(true);
    expect(remainingIntervalMs(recent, now)).toBe(INSTAGRAM_MIN_PUBLISH_INTERVAL_MS - 20 * 60 * 1000);
  });

  it("allows publish after 35 minutes", () => {
    const now = Date.parse("2026-12-24T06:00:00.000Z");
    const older = new Date(now - 36 * 60 * 1000).toISOString();
    expect(isPublishIntervalLocked(older, now)).toBe(false);
    expect(isPublishIntervalLocked(null, now)).toBe(false);
  });
});
