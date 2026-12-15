"use server";

import { getGuides } from "./policy-guides";
import { getGuidePublication } from "./guide-publication";
import { allowedTopic, questions } from "./app-question";
import { createClient } from "./supabase/server";
import { checkAndConsumeAiQuota } from "./quota";
import { callGeminiNews } from "./llm/gemini-news";

async function pickFact(title: string, kind: number, facts: string[]) {
  if (process.env.KEEPIO_APP_ADVICE_AI !== "enabled" || !process.env.GEMINI_API_KEY || !facts.length) return -1;
  try {
    const client = await createClient();
    const { data: { user } } = await client.auth.getUser();
    if (!user || !(await checkAndConsumeAiQuota(user.id)).ok) return -1;
    const response = await callGeminiNews({
      prompt: "검수한 항목 중 질문에 가장 직접적으로 답하는 항목 하나의 번호만 골라 주세요. " +
        "근거가 부족하면 -1을 선택합니다. 응답 형식은 {\"index\": 번호}입니다. " +
        JSON.stringify({ title, question: questions[kind], items: facts.map((fact, index) => ({ index, fact })) }),
      jsonMode: true, maxTokens: 48, timeoutMs: 6000,
    });
    const index = JSON.parse(response)?.index;
    return Number.isInteger(index) && index >= 0 && index < facts.length ? index : -1;
  } catch { return -1; }
}

export async function appAdvice(slug: string, kind: number, requestAi: boolean) {
  if (!allowedTopic(slug, kind)) return null;
  const guide = (await getGuides(50, { publicationOnly: true })).find(item => item.slug === slug);
  if (!guide) return null;
  const { published, evidence } = getGuidePublication(guide);
  if (!published || !evidence) return null;
  const closed = evidence.status === "closed";
  // 검수된 항목 제목에 질문의 근거가 있을 때만 구체적인 내용을 덧붙입니다.
  const labels = [/자격|연령|대상|중복 제한 판단/, /서류|발급 서비스|증빙/, /신청 방법|안내 경로|신청 경로|직접·대리대출/, /기간|마감|기한/];
  const related = evidence.conditions.find(condition => labels[kind].test(condition.item)) ?? null;
  // 생성 문장을 화면에 넣지 않고 승인된 내용과 출처만 사용합니다.
  const index = !closed && requestAi === true ? await pickFact(guide.title, kind,
    evidence.conditions.map(c => c.item + " · " + c.fact)) : -1;
  const aiAvailable = !closed && evidence.conditions.length > 0 && process.env.KEEPIO_APP_ADVICE_AI === "enabled" && !!process.env.GEMINI_API_KEY;
  return { slug, closed, related, title: guide.title, answer: evidence.answer, sources: evidence.sources,
    aiAvailable, selected: index < 0 ? null : evidence.conditions[index] };
}
