import { describe, expect, it } from "vitest";
import { CARDNEWS_BLOCKED_PHOTO_RE, pickCardnewsPhotos } from "@/lib/instagram/cardnews-photos";

describe("pickCardnewsPhotos", () => {
  it("prefers Korean housing imagery and never returns blocked stock or face photos", () => {
    const photos = pickCardnewsPhotos({
      title: "2026년 서울 청년 월세 지원",
      category: "주거",
      count: 7,
    });
    expect(photos).toHaveLength(7);
    expect(photos[0].filePath).toMatch(/housing-apartments|bukchon|seoul-city/);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(CARDNEWS_BLOCKED_PHOTO_RE);
      expect(photo.filePath).not.toMatch(/tour-guide|vaccination|calculator|dog\.webp|hanbok|pregnancy/);
      expect(photo.filePath).not.toMatch(/hipass|seoul-bus/);
    }
  });

  it("maps small-business rent posts to neighborhood photos instead of highway or bus stills", () => {
    const photos = pickCardnewsPhotos({
      title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원",
      category: "소상공인",
      count: 7,
    });
    expect(photos[0].filePath).toMatch(/housing-apartments/);
    expect(photos[0].topic).toBe("business");
    for (const photo of photos) {
      expect(photo.filePath).toMatch(/housing-apartments|rural-trip/);
      expect(photo.filePath).not.toMatch(/hipass|seoul-bus|seoul-city|bukchon|jeongeup-market|dongnae/);
      expect(photo.filePath).not.toMatch(CARDNEWS_BLOCKED_PHOTO_RE);
    }
  });

  it("keeps Hipass and Seoul bus photos on transport topics only", () => {
    const photos = pickCardnewsPhotos({
      title: "고속도로 하이패스 통행료 할인 신청",
      category: "교통",
      count: 7,
    });
    expect(photos[0].topic).toBe("highway");
    expect(photos.some((photo) => /hipass/.test(photo.filePath))).toBe(true);
    expect(photos.some((photo) => /seoul-bus/.test(photo.filePath))).toBe(false);
  });

  it("maps charter-bus support to bus stills instead of Hipass toll photos or housing shots", () => {
    const photos = pickCardnewsPhotos({
      title: "2026년 서울 전세버스 고용안정 지원금, 최대 14억 원",
      category: "소상공인",
      count: 7,
    });
    expect(photos[0].topic).toBe("transport");
    expect(photos.some((photo) => /seoul-bus/.test(photo.filePath))).toBe(true);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/hipass|housing-apartments/);
    }
  });

  it("keeps Jeju charter-bus cards off Seoul bus and Seoul skyline photos", () => {
    const photos = pickCardnewsPhotos({
      title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원",
      category: "소상공인",
      count: 7,
    });
    expect(photos[0].topic).toBe("transport");
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/hipass|seoul-bus|seoul-city|bukchon|sarangchae|deoksugung/);
      expect(photo.filePath).toMatch(/housing-apartments|rural-trip/);
    }
  });

  it("does not put Seoul landmark photos on other named localities", () => {
    for (const input of [
      { title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원", category: "소상공인" },
      { title: "2026년 강릉시 어르신 이·미용비 지원", category: "노년" },
      { title: "2026년 양양군 출산장려금: 셋째 출산 시 최대 1,500만원 지원", category: "육아·가족" },
    ]) {
      const photos = pickCardnewsPhotos({ ...input, count: 7 });
      for (const photo of photos) {
        expect(photo.filePath).not.toMatch(/seoul-bus|seoul-city|bukchon|sarangchae|deoksugung|hipass/);
      }
    }
  });

  it("does not use transit photos for childbirth or senior welfare posts", () => {
    for (const input of [
      { title: "2026년 양양군 출산장려금: 셋째 출산 시 최대 1,500만원 지원", category: "육아·가족" },
      { title: "2026년 강릉시 어르신 이·미용비 지원", category: "노년" },
    ]) {
      const photos = pickCardnewsPhotos({ ...input, count: 7 });
      for (const photo of photos) {
        expect(photo.filePath).not.toMatch(/hipass|seoul-bus/);
      }
    }
  });
});
