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
});
