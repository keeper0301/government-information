import { expect, it, vi } from "vitest";
import { questionTopic, allowedTopic } from "@/lib/app-question";
import { appAdvice } from "@/lib/app-advice";

vi.mock("@/lib/supabase/env", () => ({ hasSupabaseAnonEnv: () => false }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/quota", () => ({ checkAndConsumeAiQuota: vi.fn() }));
vi.mock("@/lib/llm/gemini-news", () => ({ callGeminiNews: vi.fn() }));
const rent = "youth-rent-checklist-2026";
const slug = "geunjang-earned-income-tax-credit-check";

it.each(["입금 날짜 알려줘", "지급 날짜는?", "언제 들어와요?", "언제쯤 나와요?", "얼마 만에 들어와요?",
  "선정 결과 나온 후 언제 입금돼요?", "선정되면 언제 나와요?", "서류 제출 후 언제 입금되나요?",
  "심사 결과 확인 후 언제 받아요?", "서류 제출 후 언제 들어와요?", "서류 제출 후 언제 받아요?"])("두 사업의 지급 질문을 구분한다 %s", text => {
  expect(questionTopic("근로장려금 " + text)).toEqual({ slug, kind: 7 });
  expect(questionTopic("청년월세 " + text)).toEqual({ slug: rent, kind: 7 });
});

it.each(["선정 결과 언제 나오나요?", "심사 결과 언제 나와요?", "언제 발표되나요?", "결과 발표일은?"])(
  "결과 발표에 신청 기한이나 입금일을 안내하지 않는다 %s", text => {
    for (const name of ["근로장려금", "청년월세"]) {
      const topic = questionTopic(name + " " + text)!;
      expect(topic.kind).toBe(9);
      expect(allowedTopic(topic.slug, topic.kind)).toBe(false);
    }
  });

it("입금 날짜 증빙과 신청 날짜를 지급일로 오인하지 않는다", () => {
  expect(questionTopic("청년월세 입금 날짜 증빙 서류")).toEqual({ slug: rent, kind: 1 });
  expect(questionTopic("근로장려금 입금 날짜 증빙 서류")).toEqual({ slug, kind: 1 });
  expect(questionTopic("청년월세 신청 날짜 알려줘")).toEqual({ slug: rent, kind: 3 });
  expect(questionTopic("근로장려금 신청 날짜 기준 소득은?")).toEqual({ slug, kind: 0 });
  expect(questionTopic("청년월세 신청 언제 받아요?")).toEqual({ slug: rent, kind: 3 });
  expect(questionTopic("청년월세 제출 후 입금 날짜 증빙 서류")).toEqual({ slug: rent, kind: 1 });
});

it.each(["지급일", "입금은 언제 돼요?", "지급 시기", "언제 받나요?", "언제 지급되나요?", "기한 후 신청했는데 언제 들어오나요?"])(
  "근로장려금 %s 질문은 신청 기한과 구분한다", q => {
    expect(questionTopic("근로장려금 " + q)).toEqual({ slug, kind: 7 });
  });

it.each(["신청일은?", "접수일자", "신청 시기", "모집 일정"])("신청 날짜 질문을 구분한다 %s", q => {
  expect(questionTopic("근로장려금 " + q)).toEqual({ slug, kind: 3 });
  expect(questionTopic("청년 월세 " + q)).toEqual({ slug: rent, kind: 3 });
});

it("지원 기간과 소득 한도, 서류, 지급 시기를 혼동하지 않는다", () => {
  expect(questionTopic("청년 월세 몇 달 받을 수 있나요?")).toEqual({ slug: rent, kind: 5 });
  expect(questionTopic("근로장려금 소득 기준은 얼마인가요?")).toEqual({ slug, kind: 0 });
  expect(questionTopic("근로장려금 신청일과 지급일은?")).toEqual({ slug, kind: 7 });
  expect(questionTopic("근로장려금 신청일 기준 재산은 얼마?")).toEqual({ slug, kind: 0 });
  expect(questionTopic("근로장려금 신청일로부터 얼마 만에 입금되나요?")).toEqual({ slug, kind: 7 });
  expect(questionTopic("근로장려금 지급액 증빙 서류")).toEqual({ slug, kind: 1 });
  expect(questionTopic("근로장려금 지급액이 언제 입금되나요?")).toEqual({ slug, kind: 7 });
  expect(questionTopic("근로장려금 신청일 기준 소득 조건은?")).toEqual({ slug, kind: 0 });
});

it("근로장려금 지급액은 가구별 한도와 국세청 근거로 답한다", async () => {
  for (const q of ["얼마 받을 수 있나요?", "최대 지급액은?", "지원금액이 궁금해요"]) {
    expect(questionTopic("근로장려금 " + q)).toEqual({ slug, kind: 5 });
  }
  const result = await appAdvice(slug, 5, false);
  expect(result?.related?.fact).toMatch(/단독.*165만.*홑벌이.*285만.*맞벌이.*330만/);
  expect(result?.sources[0].url).toContain("nts.go.kr");
  expect(allowedTopic(slug, 4)).toBe(false);
});

it("신청일과 다른 정책에는 지급 안내를 붙이지 않는다", () => {
  expect(questionTopic("근로장려금 언제까지 신청하나요?")).toEqual({ slug, kind: 3 });
  expect(allowedTopic("youth-rent-checklist-2026", 7)).toBe(false);
  expect(allowedTopic(slug, 8)).toBe(true);
  expect(allowedTopic(slug, 9)).toBe(false);
});

it("신청 유형별 지급 기한과 심사 조회를 국세청 근거와 함께 안내한다", async () => {
  const result = await appAdvice(slug, 7, false);
  expect(result?.related?.fact).toContain("4개월");
  expect(result?.related?.interpretation).toContain("심사진행상황");
  expect(result?.sources[0].url).toContain("nts.go.kr");
});
it.each(["지원 기간은 언제까지인가요?", "몇 달 동안 지원하나요?"])("월세 지원 기간 %s", q=>{
  expect(questionTopic("청년월세 "+q)).toEqual({slug:rent,kind:5});
});
it.each(["지금 신청 가능한가요?", "아직 접수 중인가요?", "지금 신청해도 되나요?"])("현재 접수 상태 %s",q=>{
  expect(questionTopic("근로장려금 "+q)).toEqual({slug,kind:3});
  expect(questionTopic("청년월세 "+q)).toEqual({slug:rent,kind:3});
});
it("기한 후 감액과 지급일을 분리한다",async()=>{
  expect(questionTopic("근로장려금 기한 후 신청하면 얼마나 깎이나요?")).toEqual({slug,kind:8});
  expect(allowedTopic(rent,8)).toBe(false);
  expect((await appAdvice(slug,8,false))?.related?.fact).toContain("95%");
});
it("접수 상태는 한국 날짜로 판단한다", async()=>{
  const clock = vi.spyOn(Date, "now");
  try {
    clock.mockReturnValue(Date.parse("2026-12-01T14:59:59Z"));
    expect((await appAdvice(slug,3,false))?.answer).toContain("기한 후 신청 기간입니다");
    clock.mockReturnValue(Date.parse("2026-12-01T15:00:00Z"));
    expect((await appAdvice(slug,3,false))?.answer).toContain("마감");
  } finally {clock.mockRestore()}
});

it.each([
  ["지금 신청 되나요", 3], ["오늘도 접수돼요?", 3], ["신청기간 지나면 얼마 줄어요", 8],
  ["기한 후 얼마나 줄어드나요", 8], ["지금 신청 조건", 0], ["신청기간 지나면 언제 입금되나요", 7],
  ["신청 기간 지나면 서류는?", 3], ["지금 신청하면 얼마 받아요", 5],
] as const)("근로장려금 표현 구분 %s", (text, kind) => {
  expect(questionTopic("근로장려금 " + text)).toEqual({ slug, kind });
});
it("청년월세 지급일과 지원 기간을 구분한다", () => {
  expect(questionTopic("청년월세 언제 입금되나요")).toEqual({ slug: rent, kind: 7 });
  expect(questionTopic("청년월세 지급기간은 언제까지인가요")).toEqual({ slug: rent, kind: 5 });
});

it("임대차 입금일 증빙은 개인별 지원금 지급일과 구분한다", () => {
  expect(questionTopic("청년월세 입금일 증빙 서류")).toEqual({slug:rent, kind:1});
});
