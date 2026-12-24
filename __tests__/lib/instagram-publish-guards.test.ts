import { describe, expect, it } from "vitest";
import { shouldSkipForPublishInterval } from "@/lib/instagram/publish-interval";
import { selectCoverVariant, eligibleCoverVariants, DEFAULT_COVER_VARIANT_WEIGHTS, coverVariantCopy } from "@/lib/instagram/cover-variant";
import { resolveCardnewsCta } from "@/lib/instagram/cardnews-cta";
import { publishCardnewsThreads, resolveCardnewsThreadsAccounts } from "@/lib/threads/cardnews-threads-publisher";
import { pickCardnewsPhotos } from "@/lib/instagram/cardnews-photos";
import { vi } from "vitest";

describe("publish interval lock", () => {
  it("skips when the latest publish is under 35 minutes and allows force", () => {
    const now = Date.parse("2026-12-24T03:00:00.000Z");
    expect(shouldSkipForPublishInterval({
      lastPublishedAt: "2026-12-24T02:40:00.000Z",
      now,
    }).skip).toBe(true);
    expect(shouldSkipForPublishInterval({
      lastPublishedAt: "2026-12-24T02:20:00.000Z",
      now,
    }).skip).toBe(false);
    expect(shouldSkipForPublishInterval({
      lastPublishedAt: "2026-12-24T02:50:00.000Z",
      now,
      force: true,
    }).skip).toBe(false);
  });
});

describe("cover variant and CTA", () => {
  it("selects an eligible cover variant from weights and keeps the choice stable", () => {
    const input = {
      slug: "boeun-rent",
      title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원",
      category: "소상공인",
      meta_description: "월 최대 30만원을 지원합니다.",
      content: "신청 기간은 2026년 4분기입니다.",
    };
    expect(eligibleCoverVariants(input)).toEqual(expect.arrayContaining(["amount", "target", "deadline"]));
    const first = selectCoverVariant(input, DEFAULT_COVER_VARIANT_WEIGHTS);
    expect(selectCoverVariant(input, DEFAULT_COVER_VARIANT_WEIGHTS)).toBe(first);
    expect(selectCoverVariant(input, { amount: 0, target: 0, deadline: 5 })).toBe("deadline");
    expect(coverVariantCopy({
      variant: "amount",
      title: input.title,
      category: input.category,
      hero: "월 30만원",
      fallbackSubline: "사장님이면 저장 · 신청 전 3개",
    }).subline).toContain("월 30만원");
    expect(coverVariantCopy({
      variant: "deadline",
      title: input.title,
      category: input.category,
      deadline: "2026년 4분기",
      fallbackSubline: "사장님이면 저장 · 신청 전 3개",
    }).subline).toContain("마감");
    expect(coverVariantCopy({
      variant: "deadline",
      title: input.title,
      category: input.category,
      fallbackSubline: "사장님이면 저장 · 신청 전 3개",
    }).subline).toContain("마감");
  });

  it("builds a short comment-to-DM CTA for the post topic", () => {
    const cta = resolveCardnewsCta({ title: "소상공인 임차료 지원", category: "소상공인", tags: [] });
    expect(cta.keyword).toBe("사장님지원");
    expect(cta.cardLine.length).toBeLessThanOrEqual(28);
    expect(cta.captionLine).toContain("DM으로 보내드려요");
    expect(cta.site).toBe("keepioo.com");
  });
});

describe("threads credential resolution", () => {
  it("skips both accounts when tokens are unset", () => {
    const previous = {
      THREADS_KEEPER_PUNCH_TOKEN: process.env.THREADS_KEEPER_PUNCH_TOKEN,
      THREADS_KEEPER_PUNCH_USER_ID: process.env.THREADS_KEEPER_PUNCH_USER_ID,
      THREADS_KEEPIOO_TOKEN: process.env.THREADS_KEEPIOO_TOKEN,
      THREADS_KEEPIOO_USER_ID: process.env.THREADS_KEEPIOO_USER_ID,
      THREADS_ACCESS_TOKEN: process.env.THREADS_ACCESS_TOKEN,
      THREADS_USER_ID: process.env.THREADS_USER_ID,
      KEEPER_PUNCH_THREADS_USER_ID: process.env.KEEPER_PUNCH_THREADS_USER_ID,
      KEEPER_PUNCH_THREADS_ACCESS_TOKEN: process.env.KEEPER_PUNCH_THREADS_ACCESS_TOKEN,
    };
    for (const key of Object.keys(previous)) delete process.env[key];
    expect(resolveCardnewsThreadsAccounts()).toEqual({ keeperPunch: null, keepioo: null });
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("records skip or error per account without throwing", async () => {
    const previous = {
      THREADS_KEEPER_PUNCH_TOKEN: process.env.THREADS_KEEPER_PUNCH_TOKEN,
      THREADS_KEEPER_PUNCH_USER_ID: process.env.THREADS_KEEPER_PUNCH_USER_ID,
      THREADS_KEEPIOO_TOKEN: process.env.THREADS_KEEPIOO_TOKEN,
      THREADS_KEEPIOO_USER_ID: process.env.THREADS_KEEPIOO_USER_ID,
      THREADS_ACCESS_TOKEN: process.env.THREADS_ACCESS_TOKEN,
      THREADS_USER_ID: process.env.THREADS_USER_ID,
      KEEPER_PUNCH_THREADS_USER_ID: process.env.KEEPER_PUNCH_THREADS_USER_ID,
      KEEPER_PUNCH_THREADS_ACCESS_TOKEN: process.env.KEEPER_PUNCH_THREADS_ACCESS_TOKEN,
    };
    for (const key of Object.keys(previous)) delete process.env[key];
    process.env.THREADS_KEEPIOO_USER_ID = "keepioo-user";
    process.env.THREADS_KEEPIOO_TOKEN = "keepioo-token";
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("threads down");
    }));

    await expect(publishCardnewsThreads({
      imageUrls: ["https://www.keepioo.com/api/instagram-card/demo/1", "https://www.keepioo.com/api/instagram-card/demo/2"],
      text: "demo",
    })).resolves.toEqual({
      keeperPunch: { account: "keeper.punch", status: "skipped", reason: "missing_credentials" },
      keepioo: { account: "keepioo_official", status: "error", reason: "network:threads down" },
    });

    vi.unstubAllGlobals();
    for (const [key, value] of Object.entries(previous)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
  });
});

describe("expanded photo pool", () => {
  it("matches market, exhibition, festival, and export posts without housing apartments", () => {
    const cases = [
      { title: "2026년 대구 칠성시장 소상공인 점포 지원", category: "소상공인", expect: /chilseong|yangnyeong|myeongdeok|daegu-/ },
      { title: "2026년 부산 벡스코 전시 박람회 참가 지원", category: "소상공인", expect: /bexco|kintex|busan-/ },
      { title: "2026년 대구 치맥 축제 참가 모집", category: "문화", expect: /chimac|chilseong|daegu-/ },
      { title: "2026년 부산항 수출 제조 물류 지원", category: "소상공인", expect: /busan|hanmi|coast|container|ferry|port|jagalchi/ },
    ];
    for (const input of cases) {
      const photos = pickCardnewsPhotos({ ...input, count: 7 });
      expect(photos[0].filePath).toMatch(input.expect);
      for (const photo of photos) {
        expect(photo.filePath).not.toMatch(/housing-apartments/);
      }
    }
  });

  it("keeps LRU from repeating recent files while unused expanded photos remain", () => {
    const first = pickCardnewsPhotos({
      title: "2026년 광주 양동시장 소상공인 지원",
      category: "소상공인",
      count: 7,
    }).map((photo) => photo.filePath.split("/").pop() ?? photo.filePath);
    const second = pickCardnewsPhotos({
      title: "2026년 광주 소상공인 정책자금 지원",
      category: "소상공인",
      recentPhotoFiles: first,
      count: 7,
    }).map((photo) => photo.filePath.split("/").pop() ?? photo.filePath);
    const unusedAfterFirst = second.filter((file) => !first.includes(file));
    expect(unusedAfterFirst.length).toBeGreaterThan(0);
    expect(second.slice(0, unusedAfterFirst.length).every((file) => !first.includes(file))).toBe(true);
  });

  it("keeps named-city posts on matching local or generic Korean stills", () => {
    const cases = [
      { title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원", category: "소상공인", banned: /daejeon-|busan-|daegu-|gwangju-|jeju-|seoul-|gwangjang|mangwon|coex|bukchon/ },
      { title: "2026년 대구 칠성시장 소상공인 점포 지원", category: "소상공인", banned: /daejeon-|busan-|gwangju-|jeju-|seoul-|gwangjang|mangwon|coex|bukchon/ },
      { title: "2026년 부산 벡스코 전시 박람회 참가 지원", category: "소상공인", banned: /daejeon-|daegu-|gwangju-|jeju-|seoul-|gwangjang|coex|hanbit/ },
      { title: "2026년 광주 양동시장 소상공인 지원", category: "소상공인", banned: /daejeon-|busan-|daegu-|jeju-|seoul-|gwangjang|mangwon|coex|bukchon/ },
      { title: "2026년 대전·세종 양조장 팝업스토어, 동행축제 기획판매전 참여기업 모집", category: "소상공인", banned: /busan-|daegu-|gwangju-|jeju-|seoul-|gwangjang|mangwon|coex|bukchon/ },
    ];
    for (const input of cases) {
      const photos = pickCardnewsPhotos({ ...input, count: 7 });
      expect(photos).toHaveLength(7);
      for (const photo of photos) {
        expect(photo.filePath).not.toMatch(input.banned);
      }
    }
  });
});
