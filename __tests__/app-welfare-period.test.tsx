import { Children, isValidElement } from "react";
import { expect, it, vi } from "vitest";
import WelfareDetailPage from "@/app/welfare/[id]/page";
import { ApplyActionDetail } from "@/components/policy/apply-action-detail";
import { buildApplyActionModel, projectDeadlines, type ApplyActionInput } from "@/lib/policy/apply-action-model";

const sample = vi.hoisted(() => ({
  id: "example", source_code: "bizinfo", title: "전북 수출물류비 지원", description: "",
  apply_start: null, apply_end: null, raw_payload: { reqstBeginEndDe: "2026-12-10 ~ 2026-12-16" },
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => {
  const query = { select: () => query, not: () => query, eq: () => query,
    single: async () => ({ data: sample }) };
  return query;
} }) }));
vi.mock("@/lib/programs", () => ({ calcDday: () => null, getRelatedPrograms: async () => [] }));

it("6월에 상세 화면을 닫지 않고 저장된 첫 마감과 공유 경로를 보존한다", async () => {
  const original = { ...sample };
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2027-06-01T00:00:00Z"));
    Object.assign(sample, {
      id: "f8a186dc-6972-4dd8-bfe6-b6d3f2567acb", source_code: "press_l2_confirm",
      source_id: "e460ed21-ec3d-423d-bbdf-5b0335542e24",
      source_url: "https://www.pocheon.go.kr/www/selectBbsNttView.do?bbsNo=5014&nttNo=807649&key=3731&pageUnit=10&pageIndex=1",
      apply_start: "2027-03-01", apply_end: "2027-03-31",
    });
    const page = await WelfareDetailPage({ params: Promise.resolve({ id: sample.id }) });
    const children = Children.toArray(page.props.children)
      .flatMap(child => isValidElement<{ children?: React.ReactNode }>(child) ? Children.toArray(child.props.children) : []);
    const detail = children.find(child => isValidElement(child) && child.type === ApplyActionDetail);
    expect(detail).toMatchObject({ props: { isClosed: false, dday: 29, applyEnd: "2027-03-31", sourcePage: "/welfare/" + sample.id } });
    expect(children).toContainEqual(expect.objectContaining({
      type: "p", props: expect.objectContaining({ role: "status", children: "접수 중 · 2027-06-01 ~ 2027-06-30" }),
    }));
  } finally {
    vi.useRealTimers();
    Object.assign(sample, original);
    Reflect.deleteProperty(sample, "source_url");
    Reflect.deleteProperty(sample, "source_id");
  }
});

it("원자료의 시작일과 마감일을 앱 저장 정보가 있는 상세 화면에 전달한다", async () => {
  const page = await WelfareDetailPage({ params: Promise.resolve({ id: sample.id }) });
  const detail = Children.toArray(page.props.children)
    .flatMap(child => isValidElement<{ children?: React.ReactNode }>(child) ? Children.toArray(child.props.children) : [])
    .find(child => isValidElement(child) && child.type === ApplyActionDetail);
  expect(detail).toMatchObject({ props: { applyStart: "2026-12-10", applyEnd: "2026-12-16" } });
});

it("과제별 마감은 일반 기한과 예외 기한을 함께 표시하고 저장 날짜와 주소를 보존한다", async () => {
  const original = { ...sample };
  try {
    Object.assign(sample, {
      title: "2027년 환경기술개발사업 신규과제 추진계획 공고",
      source_url: "https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000128466",
      description: "사업자는 2027.1.18.(월), 15:00까지, 환경R&D사업화 촉진 과제의 경우2027.2.26.(금), 15:00까지신청",
      apply_start: "2026-12-18", apply_end: "2027-02-26",
    });
    const page = await WelfareDetailPage({ params: Promise.resolve({ id: sample.id }) });
    const detail = Children.toArray(page.props.children)
      .flatMap(child => isValidElement<{ children?: React.ReactNode }>(child) ? Children.toArray(child.props.children) : [])
      .find(child => isValidElement(child) && child.type === ApplyActionDetail);
    expect(detail).toMatchObject({ props: { applyEnd: "2027-02-26", sourcePage: "/welfare/example" } });
    if (!isValidElement<ApplyActionInput>(detail)) throw new Error("신청 안내 누락");
    const input = { ...detail.props, isClosed: false, dday: 1 };
    const text = buildApplyActionModel(input).summary.when.text;
    expect(text).toContain("2026.12.18부터");
    expect(buildApplyActionModel({ ...input, isClosed: true }).summary.when.text).toContain("마감됨");
    expect(buildApplyActionModel({ ...input, sourceUrl: null }).summary.when.text).toBe("D-1");
    expect(text).toContain("일반 과제 2027.01.18 15:00");
    expect(text).toContain("환경R&D사업화 촉진 과제 2027.02.26 15:00");
    expect(buildApplyActionModel({ ...input, description: "" }).summary.when.text).toBe("D-1");
    expect(buildApplyActionModel({ ...input, applyEnd: "2027-03-01" }).summary.when.text).toBe("D-1");
  } finally {
    Object.assign(sample, original);
    Reflect.deleteProperty(sample, "source_url");
  }
});

it.each([
  "https://www.bokjiro.go.kr/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do?wlfareInfoId=WLF00006804&wlfareInfoReldBztpCd=02",
  "https://www.pocheon.go.kr/www/selectBbsNttView.do?bbsNo=5014&nttNo=807649&key=3731&pageUnit=10&pageIndex=1",
])("포천시 공식 자료 두 곳에서 분기별 신청 기간을 구분한다 %s", async sourceUrl => {
  const original = { ...sample };
  try {
    Object.assign(sample, { source_url: sourceUrl, apply_start: "2027-03-01", apply_end: "2027-03-31" });
    const page = await WelfareDetailPage({ params: Promise.resolve({ id: sample.id }) });
    const detail = Children.toArray(page.props.children)
      .flatMap(child => isValidElement<{ children?: React.ReactNode }>(child) ? Children.toArray(child.props.children) : [])
      .find(child => isValidElement(child) && child.type === ApplyActionDetail);
    if (!isValidElement<ApplyActionInput>(detail)) throw new Error("신청 안내 누락");
    const periods = projectDeadlines(sourceUrl, "", "2027-03-01", "2027-03-31");
    for (const date of ["3월 1~31일", "6월 1~30일", "9월 1~30일", "11월 1~30일"]) expect(periods).toContain(date);
    const text = buildApplyActionModel({ ...detail.props, isClosed: true }).summary.when.text;
    expect(text).toContain("매 분기");
    expect(text).not.toMatch(/^마감됨/);
    const method = "기존 수혜 가구도 매 분기 다시 신청합니다.\n기간을 확인합니다.\n기한을 지킵니다.\n방문 신청합니다.\n포천살이 온라인 신청 예정입니다.";
    const input = { ...detail.props, target: "다자녀", eligibility: null, benefits: "현물지급, 전자바우처",
      applyMethod: sourceUrl.includes("bokjiro") ? method.replaceAll("\n", " ") : method };
    const model = buildApplyActionModel(input);
    expect(model.summary.who).toMatch(/포천시.*2자녀 이상.*만 18세 이하.*1명 이상/);
    expect(model.summary.amount).toMatch(/자녀 수.*매 분기.*포천 쌀.*차등/);
    expect(model.summary.how).not.toContain("3월");
    expect(model.summary.how).not.toContain("기존 수혜");
    const steps = model.steps.map(step => step.text);
    expect(steps).toContainEqual(expect.stringMatching(/기존.*매 분기.*다시 신청/));
    expect(steps).toContainEqual(expect.stringMatching(/주소지.*행정복지센터.*방문/));
    expect(steps).toContainEqual(expect.stringMatching(/포천살이.*온라인.*예정/));
    expect(steps.join(" ")).not.toMatch(/포천살이[^.]*신청하세요/);
    expect(model.summary.how).not.toContain("선택하세요");
    expect(steps).toContainEqual(expect.stringMatching(/놓치면.*지원받을 수 없/));
    expect(steps).not.toContain(model.summary.how);
    expect(model.originalBody).toContain("기간을 확인합니다.");
    for (const change of [{ sourceUrl: sourceUrl + "0" }, { applyStart: "2028-03-01" }, { applyEnd: "2027-03-20" }]) {
      const other = buildApplyActionModel({ ...input, ...change });
      expect(other.summary.who).toBe("다자녀");
      expect(other.summary.amount).not.toContain("포천 쌀");
      expect(other.steps).not.toEqual(model.steps);
    }
    expect(projectDeadlines(sourceUrl + "0", "", "2027-03-01", "2027-03-31")).toBeNull();
    expect(projectDeadlines(sourceUrl, "", "2028-03-01", "2028-03-31")).toBeNull();
    expect(projectDeadlines(sourceUrl, "", "2027-03-01", "2027-03-20")).toBeNull();
  } finally {
    Object.assign(sample, original);
    Reflect.deleteProperty(sample, "source_url");
  }
});
