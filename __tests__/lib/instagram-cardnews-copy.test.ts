import { describe, expect, it } from "vitest";
import {
  buildCardnewsCopyPrompt,
  ungroundedFactTokens,
} from "@/lib/instagram/cardnews-prompt";
import {
  buildCardnewsThreadsText,
  splitCardnewsThreadsText,
} from "@/lib/instagram/cardnews-copy";

const input = {
  title: "2026년 서울 청년 월세 지원 신청 안내",
  meta_description: "소득 조건을 충족한 청년에게 월 최대 20만원을 지원합니다.",
  category: "주거",
  tags: ["청년"],
  content: "자세한 내용은 https://www.bokjiro.go.kr/example 에서 확인하세요. 대상은 서울 거주 청년입니다.",
  detailUrl: "https://www.keepioo.com/blog/youth-rent",
};

describe("card news v2 copy", () => {
  it("puts official-source and no-credit rules in the LLM prompt", () => {
    const prompt = buildCardnewsCopyPrompt({
      title: input.title,
      metaDescription: input.meta_description,
      content: input.content,
      category: input.category,
    });
    expect(prompt).toContain("공식 출처");
    expect(prompt).toContain("사진 출처");
    expect(prompt).toContain("7장");
    expect(prompt).toContain("공식 출처 링크는 맨 끝 단독 줄");
  });

  it("builds a threads body with hook, emoji facts, and official URL last", () => {
    const text = buildCardnewsThreadsText(input);
    const lines = text.split("\n");
    expect(lines[0]).toContain("공유");
    expect(text).toContain("✅");
    expect(text).toContain("https://www.bokjiro.go.kr/example");
    expect(text).toContain("keepioo.com");
    expect(text).toContain("DM으로 보내드려요");
    expect(lines.at(-1)).toBe("https://www.bokjiro.go.kr/example");
    expect(text).not.toMatch(/사진 출처|unsplash|pexels|자료사진/i);
  });

  it("does not split a checklist block across threads post and reply", () => {
    const text = [
      "월세 보는 사람에게 공유",
      "",
      "서울 청년 월세 지원",
      "",
      "✅ 대상 서울 거주 무주택 청년\n✅ 지원 월 최대 20만원\n✅ 신청 주민센터",
      "",
      "https://www.bokjiro.go.kr/example",
    ].join("\n");
    const split = splitCardnewsThreadsText(text, 40);
    expect(split.reply).toBeTruthy();
    expect(split.post).not.toContain("✅ 지원");
    expect(split.reply).toContain("✅ 대상 서울 거주 무주택 청년");
    expect(split.reply).toContain("✅ 신청 주민센터");
  });

  it("flags amounts that are not in the official source", () => {
    expect(ungroundedFactTokens("월 최대 99만원 지원", "월 최대 20만원 지원")).toContain("99만원");
    expect(ungroundedFactTokens("월 최대 20만원 지원", "월 최대 20만원 지원")).toEqual([]);
  });
});
