import { expect, it, vi } from "vitest";
import { questionTopic, allowedTopic } from "@/lib/app-question";
import { appAdvice } from "@/lib/app-advice";

vi.mock("@/lib/supabase/env", () => ({ hasSupabaseAnonEnv: () => false }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/quota", () => ({ checkAndConsumeAiQuota: vi.fn() }));
vi.mock("@/lib/llm/gemini-news", () => ({ callGeminiNews: vi.fn() }));
const slug = "geunjang-earned-income-tax-credit-check";

it.each(["지급일", "입금은 언제 돼요?", "지급 시기", "언제 받나요?", "언제 지급되나요?", "기한 후 신청했는데 언제 들어오나요?"])(
  "근로장려금 %s 질문은 신청 기한과 구분한다", q => {
    expect(questionTopic("근로장려금 " + q)).toEqual({ slug, kind: 7 });
  });

it("신청일과 다른 정책에는 지급 안내를 붙이지 않는다", () => {
  expect(questionTopic("근로장려금 언제까지 신청하나요?")).toEqual({ slug, kind: 3 });
  expect(allowedTopic("youth-rent-checklist-2026", 7)).toBe(false);
  expect(allowedTopic(slug, 8)).toBe(false);
});

it("신청 유형별 지급 기한과 심사 조회를 국세청 근거와 함께 안내한다", async () => {
  const result = await appAdvice(slug, 7, false);
  expect(result?.related?.fact).toContain("4개월");
  expect(result?.related?.interpretation).toContain("심사진행상황");
  expect(result?.sources[0].url).toContain("nts.go.kr");
});
