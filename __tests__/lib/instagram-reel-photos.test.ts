import { describe, expect, it } from "vitest";
import { pickReelPhotos } from "@/lib/instagram/reel-photos";

describe("pickReelPhotos", () => {
  it("prefers Korean housing imagery and never returns overseas stock filenames", () => {
    const photos = pickReelPhotos({
      title: "2026년 서울 청년 월세 지원",
      category: "주거",
      count: 5,
    });
    expect(photos).toHaveLength(5);
    expect(photos[0].filePath).toMatch(/housing-apartments|bukchon|seoul-city/);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/tour-guide|vaccination|calculator|dog\.webp/);
    }
  });

  it("avoids market, hanbok, and transit stills for non-transport policy reels", () => {
    const photos = pickReelPhotos({
      title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원",
      category: "소상공인",
      count: 7,
    });
    expect(photos).toHaveLength(7);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/jeongeup-market|hanbok|dongnae|hipass|seoul-bus|seoul-city|bukchon|hangul|housing-apartments/);
      expect(photo.filePath).not.toMatch(/daejeon-|gwangjang|mangwon|gukje|yangdong|chilseong|coex|bexco|kintex/);
    }
  });

  it("does not match 전세버스 to housing or Hipass photos", () => {
    const photos = pickReelPhotos({
      title: "2026년 서울 전세버스 고용안정 지원금, 최대 14억 원",
      category: "소상공인",
      count: 7,
    });
    expect(photos[0].filePath).toMatch(/seoul-bus/);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/hipass|housing-apartments/);
    }
  });

  it("keeps Jeju charter-bus reels on Jeju and Korean coach stills", () => {
    const photos = pickReelPhotos({
      title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원",
      category: "소상공인",
      count: 7,
    });
    expect(new Set(photos.map((photo) => photo.filePath)).size).toBe(7);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/hipass|seoul-bus|seoul-city|bukchon|housing-apartments|rural-trip/);
      expect(photo.filePath).toMatch(/jeju-|korea-charter-buses|korea-highway|hallasan-crater/);
    }
  });
});
