import { describe, expect, it } from "vitest";
import { assessInstagramCardQa, cardsFourAndSixDuplicate } from "@/lib/instagram-card-qa";
import { buildCardnewsPlan } from "@/lib/instagram/cardnews-plan";

const sample = {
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

describe("assessInstagramCardQa", () => {
  it("passes a normal 7-card policy plan", () => {
    const result = assessInstagramCardQa(sample);
    expect(result.ok).toBe(true);
    expect(result.plan.cards).toHaveLength(7);
    expect(result.caption).not.toMatch(/출처\s*[:：]|사진\s*[:：]|unsplash|pixabay/i);
  });

  it("rejects photo-credit and unverified copy on cards", () => {
    const result = assessInstagramCardQa({
      ...sample,
      title: "청년 월세 지원 Unsplash 사진: 예시",
      content: `${sample.content}\n예를 들어 미확인 금액입니다.`,
    });
    expect(result.ok).toBe(false);
    expect(result.reasons).toEqual(expect.arrayContaining([
      "forbidden_photo_credit",
    ]));
  });

  it("flags duplicated card 4 and card 6 apply copy", () => {
    const plan = buildCardnewsPlan(sample);
    plan.cards[3].items = ["주민센터에서 방문 신청합니다", "온라인으로 복지로에서 신청합니다"];
    plan.cards[3].lines = ["주민센터에서 방문 신청합니다", "온라인으로 복지로에서 신청합니다"];
    plan.cards[5].items = [
      "대상 서울 거주 무주택 청년",
      "신청 주민센터에서 방문 신청합니다",
      "신청 온라인으로 복지로에서 신청합니다",
    ];
    expect(cardsFourAndSixDuplicate(plan)).toBe(true);
  });
});
