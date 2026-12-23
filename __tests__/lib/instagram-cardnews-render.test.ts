import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { renderCardnewsPng } from "@/lib/instagram/cardnews-render";

async function pixelAt(png: Buffer, x: number, y: number): Promise<[number, number, number]> {
  const image = sharp(png).removeAlpha();
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const offset = (y * info.width + x) * info.channels;
  return [data[offset], data[offset + 1], data[offset + 2]];
}

describe("renderCardnewsPng", () => {
  it("renders a 1080×1350 photo-backed cover without a flat white card", async () => {
    const png = await renderCardnewsPng(
      {
        slug: "youth-rent",
        title: "청년 월세 지원 신청 안내",
        category: "주거",
        meta_description: "소득 조건을 충족한 청년에게 월 최대 20만원을 지원합니다.",
        content: "대상은 서울 거주 청년입니다. 신청은 주민센터에서 합니다. 문의 1350.",
      },
      1,
    );
    const meta = await sharp(png).metadata();
    expect(meta.width).toBe(1080);
    expect(meta.height).toBe(1350);
    expect(meta.format).toBe("png");
    const [topR, topG, topB] = await pixelAt(png, 540, 80);
    expect(topR + topG + topB).toBeLessThan(620);
    const [lowR, lowG, lowB] = await pixelAt(png, 540, 1240);
    expect(lowR + lowG + lowB).toBeLessThan(420);
  }, 60_000);
});
