import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AppPolicyAdvice } from "@/components/app-policy-advice";

vi.mock("@/lib/supabase/env", () => ({ hasSupabaseAnonEnv: () => false }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/quota", () => ({ checkAndConsumeAiQuota: vi.fn() }));
vi.mock("@/lib/llm/gemini-news", () => ({ callGeminiNews: vi.fn() }));

it("지난 모집 안내를 서류보다 먼저 표시하고 유료 상담을 제안하지 않는다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubEnv("KEEPIO_APP_ADVICE_AI", "enabled");
  vi.stubEnv("GEMINI_API_KEY", "시험");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<AppPolicyAdvice />));
    const input = host.querySelector("input")!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(input, "청년 월세 서류는?");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => host.querySelector("button")!.click());
    const content = host.textContent ?? "";
    expect(content).toContain("마감된 모집입니다");
    expect(content.indexOf("임대차계약서")).toBeGreaterThan(content.indexOf("마감된 모집입니다"));
    expect(content).not.toContain("상담 1회 사용");
    expect(host.querySelector('a[href^="https://"]')).toBeTruthy();
    expect(content).toContain("별도 서울시 사업");
    for (const [question, phrase, number] of [
      ["근로장려금 신청 기한은?", "2026년 하반기", "238977"],
      ["근로장려금 신청 자격은?", "2025년 귀속", "7783"],
    ]) {
      await act(async () => {
        set.call(input, question);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => host.querySelector("button")!.click());
      expect(host.textContent).toContain(phrase);
      expect(host.textContent).toContain("아래 국세청 원문");
      expect(host.querySelector('a[href*="cntntsId=' + number + '"]')).toBeTruthy();
      expect(host.textContent).not.toContain("임대차계약서");
    }
    // 같은 화면에서 다른 질문을 입력할 때 지난 회차의 답과 출처를 지워야 합니다.
    await act(async () => {
      set.call(input, "청년월세 받고 있는데 주거급여도 신청 가능한가요?");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.textContent).not.toContain("마감된 모집입니다");
    expect(host.querySelector('a[href^="https://"]')).toBeNull();
    await act(async () => host.querySelector("button")!.click());
    expect(host.textContent).toContain("두 사업의 기관");
    expect(host.textContent).toContain("특정 사업의 중복 수급 기준을 확인한 자료는 아닙니다");
    expect(host.querySelector('a[href^="https://www.bokjiro.go.kr/"]')).toBeTruthy();
    expect(host.textContent).toContain("기수혜자 제외·동일 비용·지원액 차감");
    for (const question of ["청년월세 언제 입금되나요", "청년 월세 지급일은?", "청년월세 언제 들어와요?"]) {
      await act(async () => {
        set.call(input, question);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => host.querySelector("button")!.click());
      expect(host.textContent).toContain("개인별 입금일");
      expect(host.textContent).not.toMatch(/마감된 모집|국세청|상담 1회 사용/);
      expect(host.querySelector('a[href*="bokjiro.go.kr"]')).toBeTruthy();
    }
    for (const question of ["근로장려금 언제 들어와요?", "근로장려금 언제 나와요?", "근로장려금 입금 날짜 알려줘",
      "청년월세 선정 결과 언제 나오나요?", "근로장려금 심사 결과 언제 나와요?"]) {
      await act(async () => {
        set.call(input, question);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => host.querySelector("button")!.click());
      if (question.includes("결과")) {
        expect(host.textContent).toContain("공개 검수가 끝난 안내가 없습니다");
        expect(host.textContent).not.toMatch(/개인별 입금일|신청 기간|마감된 모집|상담 1회 사용/);
      } else {
        expect(host.textContent).toContain("근로장려금 지급 시기");
        expect(host.querySelector('a[href*="nts.go.kr"]')).toBeTruthy();
      }
    }
    for (const question of ["청년월세 청주지원", "청년월세 추가 공고", "수원거주자 청년월세", "서울시 청년월세 서류", "전주시 청년 월세 마감", "2027년 청년월세 신청", "내년 청년 월세 서류", "청년 월세 2차", "제3차 청년월세", "전주 청년월세 서류", "청년월세 수원 신청", "청년 월세 2회차",
      "수원에서 청년월세 신청 가능해요?", "전주에 사는데 청년 월세 언제 신청하나요?", "청년월세 성남은 마감인가요?"]) {
      await act(async () => {
        set.call(input, question);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => host.querySelector("button")!.click());
      expect(host.textContent).not.toContain("마감된 모집입니다");
      expect(host.textContent).not.toContain("임대차계약서");
      expect(host.textContent).toContain("전국 사업의 2026년 신규 모집");
      expect(host.querySelector('a[href="/welfare"]')).toBeTruthy();
    }
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
