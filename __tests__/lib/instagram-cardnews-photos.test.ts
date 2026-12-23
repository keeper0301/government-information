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
    }
  });
});
