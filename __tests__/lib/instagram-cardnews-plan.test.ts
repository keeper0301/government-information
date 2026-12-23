import { describe, expect, it } from "vitest";
import { buildCardnewsPlan } from "@/lib/instagram/cardnews-plan";
import { CARDNEWS_RENDER_VERSION } from "@/lib/instagram/cardnews-version";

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
};

describe("buildCardnewsPlan", () => {
  it("builds a 7-card v2 plan with the required layouts", () => {
    const plan = buildCardnewsPlan(sample);
    expect(plan.version).toBe(CARDNEWS_RENDER_VERSION);
    expect(plan.cards).toHaveLength(7);
    expect(plan.cards.map((card) => card.layout)).toEqual([
      "cover",
      "metric",
      "checklist",
      "point",
      "point",
      "checklist",
      "outro",
    ]);
    expect(plan.briefingLabel).toBe("keepioo 정책 브리핑");
    expect(plan.accent).toBe("#FFD54F");
    expect(plan.cards[0].headline).toContain("청년 월세");
    expect(plan.cards[1].hero).toMatch(/20만\s*원/);
    expect(plan.cards[2].items.join(" ")).toContain("서울 거주 무주택 청년");
    expect(plan.cards[3].items.join(" ")).toContain("주민센터 방문 신청");
    expect(plan.cards[3].items.join(" ")).not.toMatch(/^방법 | 방법 /);
    expect(plan.cards[5].items.join(" ")).not.toMatch(/대상 대상|지원 지원|신청 방법/);
    expect(plan.cards[4].items.join(" ")).toContain("1350");
    expect(plan.cards[6].items.join(" ")).toContain("@keepioo_official");
  });

  it("uses the AI coral briefing badge when the topic is AI", () => {
    const plan = buildCardnewsPlan({
      ...sample,
      title: "2026년 생성형 AI 바우처 지원",
      category: "AI",
    });
    expect(plan.briefingLabel).toBe("keepioo AI 브리핑");
    expect(plan.accent).toBe("#FF7A6E");
  });
});
