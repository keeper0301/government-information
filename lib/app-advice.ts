"use server";

import { getGuides } from "./policy-guides";
import { getGuidePublication } from "./guide-publication";
import { allowedTopic, questions } from "./app-question";
import { createClient } from "./supabase/server";
import { checkAndConsumeAiQuota } from "./quota";
import { callGeminiNews } from "./llm/gemini-news";

// 안내가 검수된 귀속연도만 판정하고 다음 연도 일정은 추측하지 않습니다.
function earnedIncomePeriod() {
  const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  if (day >= "2026-05-01" && day <= "2026-06-01") return "2025년 귀속 정기 신청 기간입니다.";
  if (day >= "2026-06-02" && day <= "2026-12-01")
    return "2025년 귀속 기한 후 신청 기간입니다." + (day >= "2026-09-01" && day <= "2026-09-15"
      ? " 근로소득만 있다면 2026년 상반기분도 신청할 수 있습니다." : "");
  if (day >= "2027-03-01" && day <= "2027-03-15")
    return "2026년 하반기분 반기 신청 기간입니다. 근로소득만 있는 경우에 해당합니다.";
  if (day > "2026-12-01" && day < "2027-03-01")
    return "2025년 귀속 신청은 마감됐습니다. 2026년 하반기분 반기 신청은 2027년 3월 1일부터입니다.";
  return "아래 일정만으로 현재 접수 여부를 판단할 수 없습니다. 국세청 최신 안내를 확인하세요.";
}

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
  if (slug === "geunjang-earned-income-tax-credit-check" && !closed && kind === 8) {
    return { slug, closed, title: "근로장려금 기한 후 신청 감액", selected: null, aiAvailable: false,
      answer: "기한 후 신청에 따른 감액은 5%입니다.",
      related: { item: "기한 후 감액", fact: "기한 후 신청하면 해당 장려금의 95%를 지급합니다.",
        interpretation: "가구별 최대액의 95%가 아닙니다. 재산 등 다른 감액 사유에 따라 실제 지급액은 달라질 수 있습니다." },
      sources: [{ agency: "국세청", checkedAt: "2026-12-22", title: "근로장려금 심사 및 지급",
        url: "https://s.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7784&mi=2453", scope: "기한 후 신청 감액 기준" }],
    };
  }
  if (slug === "geunjang-earned-income-tax-credit-check" && !closed && kind === 5) {
    return { slug, closed, title: "근로장려금 최대 지급액", selected: null, aiAvailable: false,
      answer: "2025년 귀속 정기분 기준입니다. 실제 지급액은 가구 유형과 총급여액 등에 따라 달라집니다.",
      related: {
        item: "가구 유형별 연간 최대 지급액",
        fact: "단독가구는 최대 165만원, 홑벌이가구는 최대 285만원, 맞벌이가구는 최대 330만원입니다.",
        interpretation: "개인별 지급액은 홈택스 심사 결과를 확인하세요. 국세청 자료의 개정안 금액은 이 귀속연도에 적용되지 않습니다.",
      },
      sources: [{ agency: "국세청", checkedAt: "2026-12-20", title: "근로장려금 가구 유형별 지급 한도",
        url: "https://www.nts.go.kr/nts/na/ntt/selectNttInfo.do?mi=2201&nttSn=1355806",
        scope: "참고 4의 가구 유형별 최대 지급액 중 현행 기준" }],
    };
  }
  if (slug === "geunjang-earned-income-tax-credit-check" && !closed && kind === 7) {
    return { slug, closed, title: "근로장려금 지급 시기", selected: null, aiAvailable: false,
      answer: "신청 유형에 따라 지급 기한이 다릅니다. 개인별 입금일은 심사 결과에 따라 달라집니다.",
      related: {
        item: "신청 유형별 지급 기한",
        fact: "정기 신청분은 9월 말까지, 기한 후 신청분은 신청일로부터 4개월 이내입니다. 2026년 귀속 반기 신청분은 상반기분이 2026년 12월 30일, 하반기분과 정산이 2027년 6월 30일까지입니다.",
        interpretation: "사업소득이나 종교인소득이 함께 있으면 정기 신청으로 처리될 수 있습니다. 홈택스에서 근로장려금 정기·반기 신청의 ‘심사진행상황 조회’를 확인하세요.",
      },
      sources: [{ agency: "국세청", checkedAt: "2026-12-20", title: "근로장려금 심사 및 지급",
        url: "https://s.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=7784&mi=2453",
        scope: "정기·기한 후 지급 기한 및 2026년 귀속 반기 지급 일정" }],
    };
  }
  // 검수된 글이 공개된 경우에만 해당 귀속연도의 국세청 자료를 별도로 안내합니다.
  if (slug === "geunjang-earned-income-tax-credit-check" && !closed && (kind === 0 || kind === 3)) {
    const period = kind === 3;
    const related = period ? {
      item: "신청 기간과 소득 귀속연도",
      fact: "2025년 귀속 정기 신청은 2026년 5월 1일~6월 1일, 기한 후 신청은 6월 2일~12월 1일입니다. 근로소득만 있는 경우 2026년 상반기분은 2026년 9월 1~15일, 2026년 하반기분은 2027년 3월 1~15일이 반기 신청 기간입니다.",
      interpretation: "사업소득이나 종교인소득이 있다면 정기 신청 대상입니다. 다른 연도는 국세청의 해당 연도 안내를 확인하세요.",
    } : {
      item: "2025년 귀속 신청 자격",
      fact: "부부합산 연간 총소득이 단독가구 2,200만원, 홑벌이가구 3,200만원, 맞벌이가구 4,400만원 미만이어야 합니다.",
      interpretation: "2025년 6월 1일 기준 가구원 재산 합계가 2억 4천만원 미만이어야 합니다. 가구 구분과 신청 제외 조건도 확인하세요.",
    };
    const sources = [{ agency: "국세청", checkedAt: "2026-12-19",
      title: period ? "근로·자녀장려금 신청기간 및 방법" : "근로·자녀장려금 신청자격",
      url: "https://www.nts.go.kr/nts/cm/cntnts/cntntsView.do?cntntsId=" + (period ? "238977&mi=40397" : "7783&mi=2452"),
      scope: period ? "2025년 귀속 정기 및 2026년 귀속 반기 일정" : "2025년 귀속 근로장려금 기준",
    }];
    return { slug, closed, related, title: guide.title, sources, selected: null, aiAvailable: false,
      answer: period ? earnedIncomePeriod() : "다른 귀속연도에는 아래 기준을 그대로 적용하지 마세요." };
  }
  // 검수된 항목 제목에 질문의 근거가 있을 때만 구체적인 내용을 덧붙입니다.
  const labels = [/자격|연령|대상|중복 제한 판단/, /서류|발급 서비스|증빙/, /신청 방법|안내 경로|신청 경로|직접·대리대출/, /기간|마감|기한/];
  const matches = (item: string) => kind < labels.length ? labels[kind].test(item) : item === questions[kind];
  const related = evidence.conditions.find(condition => matches(condition.item)) ?? null;
  // 생성 문장을 화면에 넣지 않고 승인된 내용과 출처만 사용합니다.
  // 세부 질문은 해당하는 검수 항목이 하나로 정해져 있어 추가 호출을 하지 않습니다.
  const aiAvailable = !closed && kind < labels.length && !!related && process.env.KEEPIO_APP_ADVICE_AI === "enabled" && !!process.env.GEMINI_API_KEY;
  const index = aiAvailable && requestAi === true ? await pickFact(guide.title, kind,
    evidence.conditions.map(c => c.item + " · " + c.fact)) : -1;
  return { slug, closed, related, title: guide.title, answer: evidence.answer, sources: evidence.sources,
    aiAvailable, selected: index >= 0 && matches(evidence.conditions[index].item) ? evidence.conditions[index] : null };
}
