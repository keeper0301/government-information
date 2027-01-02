import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { ApplyBottomBar } from "@/components/policy/apply-bottom-bar";
import { BookmarkButton } from "@/components/bookmark-button";
import { ShareButton } from "@/components/share-button";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error("이동 " + path); },
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/welfare/demo",
  useRouter: () => ({ replace: () => undefined }),
}));
vi.mock("@/lib/policy/detail-viewer", () => ({
  loadDetailViewer: async () => ({ loggedIn: false, matchCount: null }),
}));
vi.mock("@/lib/nav/nav-auth-state", () => ({
  getNavAuthState: async () => ({ loggedIn: false, isAdmin: false, alarmCount: 0 }),
}));
import { ApplyActionDetail } from "@/components/policy/apply-action-detail";
// 로그인 후 신청 처리가 실제로 화면에 포함되는지 구분합니다.
vi.mock("@/components/policy/apply-alimtalk-intent", () => ({
  ApplyAlimtalkIntent: () => <span data-alarm-intent="enabled" />,
}));
import { DetailSignupCardView } from "@/components/policy/detail-signup-card";
import type { ApplyActionInput } from "@/lib/policy/apply-action-model";
const single = vi.hoisted(() => vi.fn());
const row = { id: "demo", source_id: "303", source_code: "kinfa",
  source_url: "https://www.bizinfo.go.kr/see/seeh/selectSmesPblancView.do?pblancId=PBLN_000000000110103",
  title: "창원시 희망더드림 특별자금", source: "경남신용보증재단", apply_end: null, apply_start: null };
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => {
  const query = { select: () => query, not: () => query, eq: () => query, single };
  return query;
} }) }));
vi.mock("@/lib/programs", () => ({ getRelatedPrograms: async () => [] }));
import LoanPage from "@/app/loan/[id]/page";
import LoanDraftPage from "@/app/loan/[id]/draft/page";
import { generateApplicationDraft } from "@/lib/application-draft";
vi.mock("@/lib/subscription", () => ({ requireTier: async () => true }));
vi.mock("@/lib/application-draft", () => ({ generateApplicationDraft: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({
  auth: { getUser: async () => ({ data: { user: { id: "tester" } } }) },
  from: () => {
    const query = { select: () => query, not: () => query, eq: () => query, single, maybeSingle: async () => ({ data: null }) };
    return query;
  },
}) }));
const params = Promise.resolve({ id: row.id });
it.each([row, { ...row, source_id: "106", title: "[과거 상품] 연금대출" },
  { ...row, source_id: "1", apply_end: "2020-01-01" }])("$title 종료 후 저장·공유만 유지한다", async data => {
  single.mockResolvedValueOnce({ data });
  const html = renderToStaticMarkup(await LoanPage({ params }));
  expect(html).toContain("공유하기");
  expect(html).toContain("찜하기");
  expect(html).not.toContain("신청서 초안");
});
it.each([row, { ...row, source_id: "106", title: "[과거 상품] 연금대출" },
  { ...row, source_id: "1", apply_end: "2020-01-01" }])("$title 종료 후 직접 주소로도 초안을 만들지 않는다", async data => {
  single.mockResolvedValueOnce({ data });
  vi.mocked(generateApplicationDraft).mockClear();
  await expect(LoanDraftPage({ params })).rejects.toThrow("이동 /loan/demo");
  expect(generateApplicationDraft).not.toHaveBeenCalled();
});
it.each(["kinfa", "fsc"])("창원시 종료 공고의 %s 주소에서 신청만 차단한다", async code => {
  const title = code === "fsc" ? row.title + " (경남신용보증재단)" : row.title;
  single.mockResolvedValueOnce({ data: { ...row, source_code: code, title } });
  const html = renderToStaticMarkup(await LoanPage({ params: Promise.resolve({ id: row.id }) }));
  expect(html).toContain("2025년 공고 접수 종료");
  expect(html).toContain(row.source_url);
  expect(html).not.toMatch(/신청은 이렇게|신청서 초안|data-alarm-intent|신청 기간 미확인/);
  expect(html).toContain("공유하기");
  expect(html).toContain("찜하기");
  const facts = html.match(/data-keepio-policy-facts="([^"]+)"/)?.[1];
  expect(JSON.parse((facts ?? "").replaceAll("&quot;", '"'))).toMatchObject({ path: "/loan/demo", closed: false, deadline: null });
});
it("같은 사업의 새 공고는 차단하지 않는다", async () => {
  single.mockResolvedValueOnce({ data: { ...row, source_url: row.source_url + "1" } });
  await LoanDraftPage({ params });
  expect(generateApplicationDraft).toHaveBeenCalled();
  single.mockResolvedValueOnce({ data: { ...row, source_url: row.source_url + "1" } });
  expect(renderToStaticMarkup(await LoanPage({ params: Promise.resolve({ id: row.id }) }))).toContain("신청서 초안");
});
const input: ApplyActionInput = {
  title: "장수축하금", target: "노년·어르신", region: "인천광역시", district: "계양구",
  source: "인천광역시",
  sourceUrl: "https://www.incheon.go.kr/notice/123",
  updatedAt: "2026-04-22",
  eligibility: "계양구 1년 이상 거주 100세 어르신",
  benefits: "1인 100만원 (1회)",
  loanAmount: null, interestRate: null,
  applyMethod: "주소지 관할 동 행정복지센터에 방문",
  applyUrl: null, applyStart: null, applyEnd: null,
  contactInfo: "계양구청 노인장애인과 032-450-5388",
  description: "지급 안내",
  detailedContent: "생일 달 말일에 입금합니다.",
  selectionCriteria: null, requiredDocuments: null, repaymentPeriod: null,
  dday: null,
  isClosed: false,
};
describe("ApplyActionDetail", () => {
  const loan = { ...input, kind: "loan" as const, source: "서민금융진흥원", sourceUrl: null,
    programId: "d57d3370-d240-445e-871b-d3bbfac0efcc", sourcePage: "/loan/d57d3370-d240-445e-871b-d3bbfac0efcc",
    contactInfo: null, applyMethod: "현재 취급 여부는 1397에 문의하세요.",
    guide: null, reviewCheckedAt: null, reviewReviewedAt: null };
  it.each([null, "https://www.kinfa.or.kr/apply/123"])("과거 상품은 신청 없이 이전 주소로 열람한다 %s", applyUrl => {
    const html = renderToStaticMarkup(<ApplyActionDetail {...loan} title="[과거 상품] 미소금융 취업성공대출"
      applyUrl={applyUrl} />);
    expect(html).not.toMatch(/신청 방법 알림톡|신청은 이렇게|공식 사이트에서 신청하기|가까운 서민금융진흥원 방문/);
    expect(html).not.toContain("data-alarm-intent");
    expect(html).toContain("1397");
    expect(html).toContain("원문 전체 보기");
    const facts = html.match(/data-keepio-policy-facts="([^"]+)"/)?.[1];
    expect(JSON.parse((facts ?? "").replaceAll("&quot;", '"'))).toMatchObject({
      closed: loan.isClosed, deadline: loan.applyEnd, path: loan.sourcePage,
    });
  });
  it("상담 전화와 기존 자료 보기, 알림톡을 함께 유지한다", () => {
    const sourceUrl = "https://www.keepioo.com/loan/d6003a1f-c9fb-4afc-bdb9-901b5fde0820/source";
    const html = renderToStaticMarkup(<ApplyActionDetail {...loan} sourceUrl={sourceUrl}
      applyMethod="서민금융콜센터 1397에서 지점 확인 후 방문 신청하세요." />);
    expect(html.match(/href="tel:1397"/g)).toHaveLength(1);
    expect(html).toContain("금융위 자료 보기");
    expect(html).toContain("신청 방법 알림톡 받기");
    expect(html).toContain("출처 보기");
  });
  it.each([{ kind: "welfare" as const }, { isClosed: true }, { title: "[과거 상품] 창업자금" },
    { contactInfo: "기존 문의처 02-123-4567" }])("기존 연락처와 종료 상태를 존중한다 %o", extra => {
    const html = renderToStaticMarkup(<ApplyActionDetail {...loan} {...extra} applyMethod="서민금융콜센터 1397로 문의" />);
    expect(html).not.toContain('href="tel:1397"');
    if ("contactInfo" in extra) expect(html).toContain('href="tel:021234567"');
  });
  it("예전 상품 주소에서도 요약과 하단에 금융위 발췌 자료임을 표시한다", () => {
    const sourceUrl = "https://www.keepioo.com/loan/798807f9-53b7-4852-ad64-a951399740ea/source";
    const html = renderToStaticMarkup(<ApplyActionDetail {...loan} sourceUrl={sourceUrl} applyMethod={null} />);
    const summary = html.split('id="apply-summary-title"')[1].split("</section>")[0];
    const bottom = html.slice(html.lastIndexOf("fixed inset-x-0 bottom-0"));
    for (const part of [summary, bottom]) {
      expect(part).toContain(`href="${sourceUrl}"`);
      expect(part).toContain(">금융위 자료 보기</a>");
    }
    expect(html).not.toContain("공식 공고 보기");
  });
  it.each([
    ["https://www.ttg.co.kr", "기관 홈페이지 보기"],
    ["https://www.gjsinbo.or.kr/", "기관 홈페이지 보기"],
    ["https://www.ttg.co.kr/?utm_source=test", "기관 홈페이지 보기"],
    ["https://www.bizinfo.go.kr/detail.do?pblancId=123", "공식 공고 보기"],
    ["https://www.kinfa.or.kr/financialProduct/hessalLoanGeneral.do", "기관 안내 보기"],
  ])("요약의 출처 주소 %s에 맞는 버튼을 표시한다", (sourceUrl, label) => {
    const html = renderToStaticMarkup(<ApplyActionDetail {...loan} sourceUrl={sourceUrl} />);
    const summary = html.split('id="apply-summary-title"')[1].split("</section>")[0];
    expect(summary).toContain(`href="${sourceUrl}"`);
    expect(summary).toContain(`>${label}</a>`);
  });
  it("같은 기관의 일반 상품에는 신청 안내를 유지한다", () => {
    const html = renderToStaticMarkup(<ApplyActionDetail {...loan} title="미소금융 운영자금" />);
    expect(html).toContain("data-alarm-intent");
    expect(html).toContain("신청 방법 알림톡 받기");
  });
  it.each([
    ["loan", "2026-12-18", false, "2026-12-18"],
    ["welfare", "2026-12-31", false, "2026-12-31"],
    ["loan", "2026-12-18", true, null],
    ["welfare", null, false, null],
    ["welfare", "2026-02-30", false, null],
    ["loan", "상시", false, null],
  ] as const)("해설이 없는 %s의 마감일 %s과 종료 상태 %s를 앱에 전달한다", (kind, applyEnd, isClosed, expected) => {
    const html = renderToStaticMarkup(
      <ApplyActionDetail {...input} kind={kind} applyEnd={applyEnd} isClosed={isClosed}
        programId="demo" sourcePage={`/${kind}/demo`} guide={null}
        reviewCheckedAt={null} reviewReviewedAt={null} />,
    );
    const value = html.match(/data-keepio-policy-facts="([^"]+)"/)?.[1];
    expect(JSON.parse((value ?? "").replaceAll("&quot;", '"'))).toMatchObject({
      deadline: expected, closed: isClosed, documents: [],
    });
  });
  it.each(["직접 지원(별도 신청사항 없음)", "전화 접수", "방문 신청", "전화 문의"])(
    "전화 연결은 하단에 한 번만 두고 본문에는 문의처를 남긴다 %s", applyMethod => {
      const html = renderToStaticMarkup(<ApplyActionDetail {...input} kind="welfare" applyMethod={applyMethod}
        programId="demo" sourcePage="/welfare/demo" guide={null} reviewCheckedAt={null} reviewReviewedAt={null} />);
      expect(html.match(/href="tel:0324505388"/g)).toHaveLength(1);
      expect(html).toContain("032-450-5388");
      expect(html).toContain("📞 전화 문의");
      expect(html).toContain("신청 방법 알림톡 받기");
      expect(html).toContain(applyMethod);
      if (applyMethod.startsWith("직접 지원")) {
        expect(html).not.toContain("신청은 이렇게 해요");
        expect(html).toContain("별도 신청이 필요 없어요");
      }
    });
  it("방문 카드에 전화와 알림톡, 접힌 원문을 렌더한다", () => {
    const html = renderToStaticMarkup(
      <ApplyActionDetail
        {...input}
        kind="welfare"
        programId="ae7c4623-0000-4000-8000-000000000001"
        sourcePage="/welfare/ae7c4623-0000-4000-8000-000000000001"
        guide={null}
        reviewCheckedAt={null}
        reviewReviewedAt={null}
      />,
    );
    expect(html).toContain("한 줄 요약");
    expect(html).toContain('href="https://www.incheon.go.kr/notice/123"');
    expect(html).not.toContain("준비 서류 체크리스트");
    expect(html).toContain("신청 전 확인 사항");
    expect(html).toContain("최종 조건은 공식 공고");
    expect(html).toContain("믿을 수 있는 정보인가요?");
    expect(html).toContain("부모님이 받을 수 있는 지원, 또 있을지 몰라요");
    expect(html).toContain("내 조건으로 더 찾기 (무료)");
    expect(html).toContain("원문 전체 보기");
    expect(html).toContain("생일 달 말일에 입금합니다.");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("tel:0324505388");
    expect(html).toContain("신청 방법 알림톡 받기");
    expect(html).toContain("📞 전화 문의");
    expect(html).not.toContain("원문 확인일");
    expect(html).not.toContain("사람 검수일");
    expect(html).not.toContain("검수 중");
    expect(html).not.toContain("신청 기간 확인 필요");
  });
  it("로그인 상태에서는 조건에 맞는 지원 개수를 보여 준다", () => {
    const html = renderToStaticMarkup(
      <DetailSignupCardView audience="self" viewer={{ loggedIn: true, matchCount: 12 }} />,
    );
    expect(html).toContain("내 조건에 맞는 지원 12개");
    expect(html).not.toContain("부모님");
  });
  it("조건이 없는 로그인 사용자는 개수를 만들지 않는다", () => {
    const html = renderToStaticMarkup(
      <DetailSignupCardView audience="parent" viewer={{ loggedIn: true, matchCount: null }} />,
    );
    expect(html).toContain("내 조건에 맞는 지원");
    expect(html).not.toMatch(/\d+개/);
    expect(html).toContain("지역·나이를 고르면 개수를 보여드려요.");
  });
});
describe("좁은 상세 화면의 하단 동작", () => {
  it("하단 높이를 본문에 확보하고 떠날 때 여백을 복원한다", () => {
    const previous = document.body.style.paddingBottom;
    const host = document.createElement("div");
    const root = createRoot(host);
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(143);
    try {
      flushSync(() => root.render(<ApplyBottomBar programId="demo" programTable="loan_programs" sourcePage="/loan/demo"
        primary={{ type: "alimtalk", label: "신청 방법 알림톡 받기" }} secondary={null} />));
      expect(document.body.style.paddingBottom).toBe("143px");
    } finally { root.unmount(); height.mockRestore(); }
    expect(document.body.style.paddingBottom).toBe(previous);
  });
  it("공식 신청과 문의가 겹치지 않게 줄바꿈하고 두 주소를 유지한다", () => {
    const html = renderToStaticMarkup(<ApplyBottomBar
      programId="demo" programTable="welfare_programs" sourcePage="/welfare/demo"
      primary={{ type: "apply", href: "https://example.org/apply", label: "공식 사이트에서 신청하기" }}
      secondary={{ type: "phone", tel: "tel:1397", display: "1397", label: "전화 문의" }}
    />);
    expect(html).toContain("https://example.org/apply");
    expect(html).toContain("tel:1397");
    expect(html).toContain("공식 사이트에서 신청하기");
    expect(html).toContain("flex-wrap");
    expect(html.match(/min-h-13/g)).toHaveLength(2);
    expect(html.match(/text-base/g)).toHaveLength(2);
  });
  it("찜하기와 공유하기는 글자 크기와 최소 높이가 같다", () => {
    const html = renderToStaticMarkup(<><BookmarkButton programType="loan" programId="demo" /><ShareButton /></>);
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("공유하기");
    expect(html.match(/min-h-12/g)).toHaveLength(2);
    expect(html.match(/text-base/g)).toHaveLength(2);
  });
});

describe("모바일 복지 신청 안내", () => {
  function view(applyMethod: string, applyUrl: string | null = null) {
    const root = document.createElement("div");
    root.innerHTML = renderToStaticMarkup(<ApplyActionDetail {...input} applyMethod={applyMethod}
      applyUrl={applyUrl} kind="welfare" guide={null} reviewCheckedAt={null} reviewReviewedAt={null}
      programId="test" sourcePage="/welfare/test" />);
    return root;
  }
  it("신청 방법을 한 번만 표시하고 확인 안내에는 번호를 붙이지 않는다", () => {
    const root = view("읍면사무소 방문 신청");
    expect(root.textContent?.split("읍면사무소 방문 신청")).toHaveLength(2);
    expect(root.textContent).toContain("최종 조건은 공식 공고");
    expect(root.querySelector("ol")?.textContent ?? "").not.toContain("최종 조건");
  });
  it("방문처 외의 준비 서류와 지급 방법을 별도 항목으로 남긴다", () => {
    const root = view("방문 신청 절차: 1. 신청방법 : 읍.면사무소 및 군청 2. 신청서류 - 통장 사본 3.. 지급방법 : 신청계좌에 직접 입금");
    expect(root.querySelector("dl")?.textContent).toContain("읍.면사무소 및 군청 방문 신청");
    expect(root.textContent).toContain("통장 사본");
    expect(root.textContent).toContain("신청계좌에 직접 입금");
    expect(root.querySelector("ol")?.textContent ?? "").not.toContain("지급방법");
  });
  it("요약과 같은 문구라도 실제 신청 링크는 보존한다", () => {
    const root = view("온라인 신청", "https://www.incheon.go.kr/apply/123");
    expect(root.querySelector('a[href="https://www.incheon.go.kr/apply/123"]')).not.toBeNull();
  });
});
