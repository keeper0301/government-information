import { describe, expect, it, vi } from "vitest";
import { BASE_CAP, BOOSTED_CAP, decideCap } from "@/lib/press-ingest/ingest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

describe("decideCap — 광역 보도자료 후보 동적 cap", () => {
  it("후보 0건 → BASE_CAP (30, 평소)", () => {
    expect(decideCap(0)).toBe(BASE_CAP);
    expect(BASE_CAP).toBe(30);
  });

  it("후보 30건 (경계) → BASE_CAP — cap 동일", () => {
    expect(decideCap(30)).toBe(BASE_CAP);
  });

  it("후보 31건 (적체 시작) → BOOSTED_CAP (50)", () => {
    expect(decideCap(31)).toBe(BOOSTED_CAP);
    expect(BOOSTED_CAP).toBe(50);
  });

  it("후보 200건 (probe 한계) → BOOSTED_CAP", () => {
    expect(decideCap(200)).toBe(BOOSTED_CAP);
  });
});

it("최근 7일 미처리 원문만 예약 분류 대상으로 요청한다", async () => {
  const filter = await import("@/lib/press-ingest/filter");
  const lookup = vi.spyOn(filter, "getPressIngestCandidates").mockResolvedValue([]);
  try {
    const { runAutoIngest } = await import("@/lib/press-ingest/ingest");
    const candidates = await import("@/lib/press-ingest/candidates");
    const confirm = vi.spyOn(candidates, "autoConfirmPendingPressCandidates").mockResolvedValue({
      confirmed: 0, fallback_filled: 0, skipped_no_url: 0, errors: [],
      layer_breakdown: { llm: 0, body_urls: 0, body_regex: 0, province: 0, source_url: 0 },
    });
    await runAutoIngest();
    expect(lookup).toHaveBeenCalledWith(168, 200, true);
    expect(confirm).toHaveBeenCalledWith({ limit: 50 });
  } finally {
    vi.restoreAllMocks();
  }
});
