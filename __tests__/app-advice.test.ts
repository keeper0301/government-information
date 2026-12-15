import { it, expect, vi, afterEach } from "vitest";
import { appAdvice } from "@/lib/app-advice";
import { questionTopic } from "@/lib/app-question";
import { callGeminiNews } from "@/lib/llm/gemini-news";
import { checkAndConsumeAiQuota } from "@/lib/quota";

vi.mock("@/lib/supabase/env", () => ({ hasSupabaseAnonEnv: () => false }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "시험" } } }) } }),
}));
vi.mock("@/lib/quota", () => ({ checkAndConsumeAiQuota: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/llm/gemini-news", () => ({ callGeminiNews: vi.fn() }));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });

const slug = "documents-before-government-benefit";
it("질문 원문과 개인 정보는 조회 조건에 포함하지 않는다", () => {
  expect(questionTopic("홍길동 010-0000-0000 서류 필요해요")).toEqual({ slug, kind: 1 });
  expect(questionTopic("내 통장에 얼마가 들어오나요")).toBeNull();
});
it("검수된 실제 안내와 출처를 반환하며 기본 조회는 비용을 쓰지 않는다", async () => {
  const result = await appAdvice(slug, 1, false);
  expect(result?.sources[0].url).toMatch(/^https:\/\//);
  expect(result?.answer).toContain("서류");
  expect(checkAndConsumeAiQuota).not.toHaveBeenCalled();
  expect(callGeminiNews).not.toHaveBeenCalled();
});
it("알 수 없는 주제와 범위를 벗어난 질문 유형은 거부한다", async () => {
  expect(await appAdvice("other", 1, true)).toBeNull();
  expect(await appAdvice(slug, -2, true)).toBeNull();
});
it("모델이 지어낸 문구를 무시하고 승인된 항목만 반환한다", async () => {
  vi.stubEnv("KEEPIO_APP_ADVICE_AI", "enabled");
  vi.stubEnv("GEMINI_API_KEY", "시험");
  vi.mocked(callGeminiNews).mockResolvedValueOnce(JSON.stringify({ index: 0, message: "무조건 선정" }));
  const result = await appAdvice(slug, 1, true);
  expect(result?.selected?.fact).toBeTruthy();
  expect(JSON.stringify(result)).not.toContain("무조건 선정");
  vi.mocked(callGeminiNews).mockResolvedValueOnce('{"index":9999}');
  expect((await appAdvice(slug, 1, true))?.selected).toBeNull();
});
it("한도 확인 실패 시 생성 비용 없이 기존 안내로 돌아간다", async () => {
  vi.stubEnv("KEEPIO_APP_ADVICE_AI", "enabled");
  vi.stubEnv("GEMINI_API_KEY", "시험");
  vi.mocked(checkAndConsumeAiQuota).mockRejectedValueOnce(new Error("한도 확인 실패"));
  expect((await appAdvice(slug, 1, true))?.selected).toBeNull();
  expect(callGeminiNews).not.toHaveBeenCalled();
});

it("청년 월세 예시 질문에는 마감된 회차의 서류와 출처만 제공하며 비용을 쓰지 않는다", async () => {
  vi.stubEnv("KEEPIO_APP_ADVICE_AI", "enabled");
  vi.stubEnv("GEMINI_API_KEY", "시험");
  const question = questionTopic("청년 월세 서류는?")!;
  const result = await appAdvice(question.slug, question.kind, true);
  expect(result?.closed).toBe(true);
  expect(result?.answer).toContain("마감");
  expect(result?.related?.fact).toContain("임대차계약서");
  expect(result?.sources.length).toBeGreaterThan(0);
  expect(result?.aiAvailable).toBe(false);
  expect(checkAndConsumeAiQuota).not.toHaveBeenCalled();
  expect(callGeminiNews).not.toHaveBeenCalled();
});

it("무료 안내에서도 질문 종류별로 다른 검수 근거를 보여준다", async () => {
  const fund = "small-business-policy-fund-mistakes";
  expect((await appAdvice(fund, 1, false))?.related?.item).toContain("서류");
  expect((await appAdvice(fund, 3, false))?.related?.item).toContain("기간");
});

it("서로 다른 사업 두 개를 묻는 질문은 첫 번째 사업으로 단정하지 않는다", () => {
  expect(questionTopic("청년월세와 근로장려금 둘 다 신청할 수 있나요?")).toBeNull();
  expect(questionTopic("청년 월세와 근로장려금 중복 가능?")?.slug).toBe("policy-duplicate-benefit-limits");
});

it.each(["복지로", "전화 문의", "마감"])("%s 안내에 선택할 항목이 없으면 기본 안내만 제공한다", async input => {
  vi.stubEnv("KEEPIO_APP_ADVICE_AI", "enabled");
  vi.stubEnv("GEMINI_API_KEY", "시험");
  const topic = questionTopic(input)!;
  const result = await appAdvice(topic.slug, topic.kind, true);
  expect(result?.sources.length).toBeGreaterThan(0);
  expect(result?.aiAvailable).toBe(false);
  expect(checkAndConsumeAiQuota).not.toHaveBeenCalled();
  expect(callGeminiNews).not.toHaveBeenCalled();
});
