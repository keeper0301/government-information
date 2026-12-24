import { describe, expect, it } from "vitest";
import { resolveCardnewsCta } from "@/lib/instagram/cardnews-cta";
import { pickCardnewsPhotos } from "@/lib/instagram/cardnews-photos";
import { isPublishIntervalLocked, remainingIntervalMs } from "@/lib/instagram/publish-interval";
import { resolveCoverAbHook } from "@/lib/instagram/cover-ab";

describe("publish interval lock", () => {
  it("locks when the latest publish is under 35 minutes", () => {
    const now = Date.parse("2026-12-24T03:00:00.000Z");
    expect(isPublishIntervalLocked("2026-12-24T02:40:00.000Z", now)).toBe(true);
    expect(isPublishIntervalLocked("2026-12-24T02:20:00.000Z", now)).toBe(false);
    expect(remainingIntervalMs("2026-12-24T02:40:00.000Z", now)).toBeGreaterThan(0);
  });
});

describe("cover variant and CTA", () => {
  it("keeps a stable cover A/B hook for the same slug", () => {
    const input = {
      slug: "boeun-rent",
      title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원",
      category: "소상공인",
      description: "월 최대 30만원을 지원합니다.",
    };
    const first = resolveCoverAbHook(input);
    expect(resolveCoverAbHook(input)).toEqual(first);
    expect(first.variant).toMatch(/benefit|deadline|checklist/);
    expect(first.label.length).toBeGreaterThan(4);
  });

  it("builds a short comment-to-DM CTA for the post topic", () => {
    const cta = resolveCardnewsCta({ title: "소상공인 임차료 지원", category: "소상공인", tags: [] });
    expect(cta.keyword).toBe("사장님지원");
    expect(cta.cardLine.length).toBeLessThanOrEqual(28);
    expect(cta.captionLine).toContain("DM으로 보내드려요");
    expect(cta.site).toBe("keepioo.com");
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

  it("keeps named-city posts on matching local or generic Korean stills", () => {
    const cases = [
      { title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원", category: "소상공인", banned: /daejeon-|busan-|daegu-|gwangju-|jeju-|seoul-|gwangjang|mangwon|coex|bukchon|kintex/ },
      { title: "2026년 대구 칠성시장 소상공인 점포 지원", category: "소상공인", banned: /daejeon-|busan-|gwangju-|jeju-|seoul-|gwangjang|mangwon|coex|bukchon|kintex/ },
      { title: "2026년 부산 벡스코 전시 박람회 참가 지원", category: "소상공인", banned: /daejeon-|daegu-|gwangju-|jeju-|seoul-|gwangjang|coex|hanbit|kintex/ },
      { title: "2026년 광주 양동시장 소상공인 지원", category: "소상공인", banned: /daejeon-|busan-|daegu-|jeju-|seoul-|gwangjang|mangwon|coex|bukchon|kintex/ },
      { title: "2026년 대전·세종 양조장 팝업스토어, 동행축제 기획판매전 참여기업 모집", category: "소상공인", banned: /busan-|daegu-|gwangju-|jeju-|seoul-|gwangjang|mangwon|coex|bukchon|kintex/ },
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
