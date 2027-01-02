import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApplySummary } from "@/components/policy/apply-summary";
import { buildApplyActionModel } from "@/lib/policy/apply-action-model";

const long = "신청 조건입니다. ".repeat(52) + "다른 사업과 중복 지원 불가";

function render(who: string, amount: string, loan = false) {
  const model = buildApplyActionModel({
    title: "지원 사업", target: null, region: null, district: null, source: null,
    sourceUrl: null, updatedAt: null, eligibility: who, benefits: amount,
    loanAmount: null, interestRate: null, applyMethod: "방문 신청", applyUrl: null,
    applyStart: null, applyEnd: null, contactInfo: null, description: null,
    detailedContent: null, selectionCriteria: null, requiredDocuments: null,
    repaymentPeriod: null, dday: null, isClosed: false,
  });
  model.summary.when = { text: "오늘 마감", urgent: true };
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <ApplySummary model={model} documents={[]} sourceUrl={null} programId="test"
      programTable={loan ? "loan_programs" : "welfare_programs"} sourcePage="/welfare/test" />,
  );
  return container;
}

describe("긴 복지정책 요약", () => {
  it("500자는 그대로 두고 501자부터 펼치며 원문을 보존한다", () => {
    const root = render("가".repeat(500), "나".repeat(501));
    expect(root.querySelectorAll("details")).toHaveLength(1);
    expect(root.querySelector("details")?.textContent).toContain("나".repeat(501));
    expect(root.querySelector("dd")?.textContent).toBe("가".repeat(500));
  });

  it("대상과 내용을 따로 펼치고 마감과 신청 방법은 항상 표시한다", () => {
    const root = render(long, long + "입니다.");
    const panels = root.querySelectorAll("details");
    expect(panels).toHaveLength(2);
    for (const [index, panel] of Array.from(panels).entries()) {
      const button = panel.querySelector("summary")!;
      expect(button.textContent).toContain(index ? "지원 내용" : "지원 대상");
      expect(panel.open).toBe(false);
      button.click();
      expect(panel.open).toBe(true);
      expect(panel.textContent).toContain(long);
      expect(panels[1 - index].open).toBe(false);
      button.click();
      expect(panel.open).toBe(false);
    }
    const fields = root.querySelectorAll("dd");
    expect(fields[2].textContent).toBe("오늘 마감");
    expect(fields[2].querySelector("details")).toBeNull();
    expect(fields[3].textContent).toBe("방문 신청");
  });

  it("대상과 내용이 완전히 같은 긴 문구는 한 번만 표시한다", () => {
    const root = render(long, long);
    expect(root.querySelectorAll("details")).toHaveLength(1);
    expect(root.querySelector("dt")?.textContent).toBe("지원 대상·내용");
    expect(root.querySelector("details")?.textContent).toContain(long);
  });

  it("금융상품과 짧은 정책은 기존 형태를 유지한다", () => {
    expect(render(long, long, true).querySelector("details")).toBeNull();
    expect(render("거주자", "10만 원").querySelector("details")).toBeNull();
  });
});
