import { describe, expect, it } from "vitest";
import { assessCardnewsQa } from "@/lib/instagram/cardnews-qa";
import { buildCardnewsPlan } from "@/lib/instagram/cardnews-plan";
import { buildCardnewsCaption, buildCardnewsThreadsText } from "@/lib/instagram/cardnews-copy";

const post = {
  slug: "youth-rent",
  title: "2026년 서울 청년 월세 지원 신청 안내",
  category: "주거",
  meta_description: "소득 조건을 충족한 청년에게 월 최대 20만원을 지원합니다.",
  content: `
| 지원 대상 | 서울 거주 무주택 청년 |
| 지원 혜택 | 월 최대 20만원 월세 지원 |
| 신청 방법 | 주민센터 방문 신청 |
문의 1350
`,
  tags: ["청년"],
  detailUrl: "https://www.keepioo.com/blog/youth-rent",
};

describe("assessCardnewsQa", () => {
  it("passes a grounded 7-card plan with photos and no credits", () => {
    const plan = buildCardnewsPlan(post);
    const caption = buildCardnewsCaption(post);
    const threadsText = buildCardnewsThreadsText(post);
    const result = assessCardnewsQa({
      plan,
      caption,
      threadsText,
      photoFiles: ["housing-apartments.webp", "bukchon.webp", "seoul-city.webp", "korea-garden-path.webp", "housing-apartments.webp", "bukchon.webp", "seoul-city.webp"],
      sourceText: [post.title, post.meta_description, post.content].join("\n"),
    });
    expect(result.ok).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it("rejects clipped copy, hypothetical examples, photo credits, and empty photos", () => {
    const plan = buildCardnewsPlan(post);
    plan.cards[0].headline = "청년 월세 지원…";
    plan.cards[2].items = ["예를 들어 서울 청년이라면"];
    const result = assessCardnewsQa({
      plan,
      caption: "사진 출처: Wikimedia CC0",
      photoFiles: ["housing-apartments.webp"],
      sourceText: post.content,
    });
    expect(result.ok).toBe(false);
    expect(result.reasons).toEqual(expect.arrayContaining([
      "card_1_clipped",
      "card_3_hypothetical",
      "caption_photo_credit",
      "empty_photo",
    ]));
  });

  it("rejects card 4 and card 6 when they repeat the same apply copy", () => {
    const plan = buildCardnewsPlan(post);
    plan.cards[5].headline = plan.cards[3].headline;
    plan.cards[5].items = [...plan.cards[3].items];
    const result = assessCardnewsQa({
      plan,
      caption: buildCardnewsCaption(post),
      photoFiles: Array.from({ length: 7 }, () => "bukchon.webp"),
      sourceText: [post.title, post.meta_description, post.content].join("\n"),
    });
    expect(result.reasons).toContain("card_4_6_overlap");
  });
});
