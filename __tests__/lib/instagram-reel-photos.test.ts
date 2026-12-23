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
      expect(photo.filePath).not.toMatch(/jeongeup-market|hanbok|dongnae|hipass|seoul-bus|hangul/);
    }
  });
});
