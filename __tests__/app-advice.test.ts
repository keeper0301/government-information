import { DISTRICTS_BY_PROVINCE } from "@/lib/regions";
import { it, expect, vi, afterEach } from "vitest";
import { appAdvice } from "@/lib/app-advice";
import { outsideRentGuide, questionTopic } from "@/lib/app-question";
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
it.each([
  ["청년월세 소득 기준은?", "소득·재산"],
  ["청년월세 신청 기간", "기간·접수 상태"],
  ["청년월세 접수 기간", "기간·접수 상태"],
  ["청년월세 신청 가능 기간은?", "기간·접수 상태"],
  ["청년월세 신청할 수 있는 기간", "기간·접수 상태"],
  ["청년월세 신청할 수 있는 대상", "연령·거주"],
  ["청년월세 신청 시 소득 조건", "소득·재산"],
  ["청년월세 신청 대상", "연령·거주"],
  ["청년월세 신청 자격", "연령·거주"],
  ["청년월세 신청 조건", "연령·거주"],
  ["청년월세 지원 기간은 몇 개월인가요?", "지원액·지급 범위"],
  ["청년월세 신청 자격 증빙 서류", "서류·공식 안내 경로"],
  ["청년 월세 얼마까지 지원해요?", "지원액·지급 범위"],
  ["소상공인 정책자금 금리는 얼마예요?", "금리"],
  ["청년월세 소득 증빙 서류는?", "서류·공식 안내 경로"],
])("질문과 일치하는 검수 항목을 선택한다 %s", async (input, item) => {
  const topic = questionTopic(input)!;
  const answer = await appAdvice(topic.slug, topic.kind, false);
  expect(answer?.related?.item).toBe(item);
  expect(answer?.sources.length).toBeGreaterThan(0);
  if (input.includes("청년")) expect(answer?.closed).toBe(true);
});

it("서류 질문에서 수수료 항목을 고르면 기본 안내를 유지한다", async () => {
  vi.stubEnv("KEEPIO_APP_ADVICE_AI", "enabled");
  vi.stubEnv("GEMINI_API_KEY", "시험");
  vi.mocked(callGeminiNews).mockResolvedValueOnce('{"index":2}');
  const answer = await appAdvice(slug, 1, true);
  expect(answer?.selected).toBeNull();
  expect(answer?.related?.item).toBe("발급 서비스·기관");
});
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

it.each(["2026년 청년 월세", "청년월세 보증금 2000만원", "청년월세 2026 신청 서류", "청년월세 임대차계약서 구비 방법", "청년월세 신청 서류 중 구비할 것", "청년월세 2차례 입금", "청년월세 신청 시 수원지 확인",
  "청년월세 임대차계약서구비 방법", "청년월세 서류중구비할 것", "청년월세 신청서구비 서류"])("%s를 다른 연도나 지역의 요청으로 오인하지 않는다", text => {
  expect(outsideRentGuide(text)).toBe(false);
});

it.each(["2027 청년월세", "27년 청년월세", "강원특별자치도 청년월세", "충청북도 청년월세", "고성군 청년월세", "서구 청년월세", "청년월세 추가 모집", "청년 월세 2차 접수", "청년월세 다음 신청 기간", "청년 월세 2차", "제3차 청년월세", "전주 청년월세 서류", "청년월세 수원 신청", "청년 월세 2회차",
  "서구 청년월세 계약서구비", "대구 중구 청년월세 구비서류", "청년월세 서구비용 지원"])("%s에 지난 전국 모집을 적용하지 않는다", text => {
  expect(outsideRentGuide(text)).toBe(true);
});

it.each(["청년월세 임대차계약서구비 방법", "청년 월세 신청서 구비 방법"])("%s는 서류 근거로 안내한다", input => {
  expect(questionTopic(input)?.kind).toBe(1);
});

it.each(["청년월세와 근로장려금을 함께 받을 수 있나요?", "청년월세와 주거급여 중복 가능?", "근로장려금과 자녀장려금 동시에 받을 수 있나요?",
  "주거급여 받으면서 청년월세도 함께 받을 수 있나요?", "청년월세 중복 수급 제한은?"])
  ("%s는 특정 모집의 마감 여부 대신 중복 제한 확인 방법을 안내한다", async input => {
    const topic = questionTopic(input)!;
    expect(topic.slug).toBe("policy-duplicate-benefit-limits");
    const result = await appAdvice(topic.slug, topic.kind, false);
    expect(result?.answer).toContain("두 사업");
    expect(result?.closed).toBeFalsy();
    expect(result?.sources.length).toBeGreaterThan(0);
  });

it.each(["주거급여를 받으면 청년월세도 받을 수 있나요?", "청년월세 받고 있는데 주거급여도 신청 가능한가요?",
  "근로장려금 수급 중인데 자녀장려금도 받을 수 있나요?", "청년월세와 근로장려금 둘 다 받을 수 있나요?"])
  ("%s는 두 사업의 동시 수급을 묻는 질문이다", input => {
    expect(questionTopic(input)?.slug).toBe("policy-duplicate-benefit-limits");
  });

it.each(["청년월세 신청서와 등본 둘 다 받을 수 있나요?", "청년월세 받으면 다음 달에도 받을 수 있나요?"])
  ("%s는 한 사업에 대한 질문이다", input => {
    expect(questionTopic(input)?.slug).toBe("youth-rent-checklist-2026");
  });

it("중복 제출은 중복 수급으로 해석하지 않는다", () => {
  expect(questionTopic("청년월세 서류 중복 제출해야 하나요?")).toEqual({
    slug: "youth-rent-checklist-2026", kind: 1,
  });
});

it("시 이름에 지원과 거주자를 붙여도 전국 모집으로 안내하지 않는다", () => {
  const cities = Object.values(DISTRICTS_BY_PROVINCE).flat().filter(name => name.endsWith("시"));
  expect(cities.length).toBeGreaterThan(70);
  for (const city of cities) {
    for (const tail of ["지원", "거주자"]) {
      const query = "청년월세 " + city.slice(0, -1) + tail;
      expect(outsideRentGuide(query), query).toBe(true);
    }
  }
});

it.each([
  ["청년월세 신청하려는데 제가 대상인가요", 0],
  ["청년 월세 신청할 때 통장 사본도 필요한가요", 1],
  ["청년월세 입금 내역 증빙", 1],
  ["청년 월세 임대차계약서 필요해요", 1],
  ["청년 월세 신청 방법", 2],
  ["청년월세 지원 대상자 신청 방법", 2],
  ["청년월세 임대차계약서 제출 기한", 3],
  ["청년월세 통장사본 제출방법", 2],
  ["청년 월세 신청 기한", 3],
] as const)("%s 문의 의도를 구분한다", (text, kind) => {
  expect(questionTopic(text)?.kind).toBe(kind);
});

it.each(["청년월세청주지원", "청주청년월세", "청년월세수원거주자"])("%s도 지역 문의로 본다", text => {
  expect(outsideRentGuide(text)).toBe(true);
});

it.each([["근로장려금 신청 기한은?", "신청 기간", "2027년 3월"], ["근로장려금 신청 자격은?", "신청 자격", "가구"]])(
  "근로장려금 질문에 맞는 국세청 근거를 준다 %s", async (question, item, part) => {
    const topic = questionTopic(question)!;
    const result = await appAdvice(topic.slug, topic.kind, false);
    expect(result?.related?.item).toContain(item);
    expect(result?.related?.fact).toContain(part);
    expect(result?.sources[0].agency).toBe("국세청");
  });
