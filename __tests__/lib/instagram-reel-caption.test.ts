import { describe, expect, it } from "vitest";
import { buildInstagramReelCaption, extractOfficialSourceUrl } from "@/lib/instagram/reel-caption";

describe("instagram reel caption", () => {
  it("uses a one-line hook, fact bullets, and the official URL on the last line", () => {
    const caption = buildInstagramReelCaption({
      title: "2026년 서울 청년 월세 지원 신청 안내",
      meta_description: "소득 조건을 충족한 청년에게 월 최대 20만원을 지원합니다.",
      category: "주거",
      tags: ["청년"],
      content: "자세한 내용은 https://www.bokjiro.go.kr/example 에서 확인하세요. 대상은 서울 거주 청년입니다. 신청은 주민센터에서 합니다.",
      detailUrl: "https://www.keepioo.com/blog/youth-rent",
    });
    const lines = caption.split("\n");
    expect(lines[0]).toContain("공유");
    expect(caption).toContain("✅");
    expect(lines.at(-1)).toBe("https://www.bokjiro.go.kr/example");
    expect(caption).not.toMatch(/사진 출처|unsplash|pexels|자료사진/i);
  });

  it("falls back to the keepioo article URL when no official link is present", () => {
    expect(extractOfficialSourceUrl("공식 누리집에서 확인", "https://www.keepioo.com/blog/x")).toBe(
      "https://www.keepioo.com/blog/x",
    );
  });

  it("extracts official URLs from HTML anchors without attribute quotes", () => {
    expect(
      extractOfficialSourceUrl(
        '<a href="https://www.bokjiro.go.kr/example">안내</a>',
        "https://www.keepioo.com/blog/x",
      ),
    ).toBe("https://www.bokjiro.go.kr/example");
  });
});
