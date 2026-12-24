import { describe, expect, it } from "vitest";
import { COVER_HOOK_VARIANTS, resolveCoverAbHook, resolveCoverHookVariant } from "@/lib/instagram/cover-ab";

describe("cover A/B hook variants", () => {
  it("assigns a stable variant per slug", () => {
    const first = resolveCoverHookVariant("youth-rent");
    expect(COVER_HOOK_VARIANTS).toContain(first);
    expect(resolveCoverHookVariant("youth-rent")).toBe(first);
  });

  it("changes cover copy by variant without housing copy on 전세버스", () => {
    const hook = resolveCoverAbHook({
      slug: "jeju-bus",
      title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원",
      category: "소상공인",
    });
    expect(hook.label).toContain("사장님이면 저장");
    expect(hook.label).not.toContain("월세·전세");
    expect(hook.variant).toMatch(/benefit|deadline|checklist/);
  });
});
