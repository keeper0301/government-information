import { applicationCloseTime, applicationStatus } from "@/lib/policy/application-deadline";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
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

import { TimedApplyDetail } from "@/components/policy/timed-apply-detail";

import type { ApplyActionInput } from "@/lib/policy/apply-action-model";

const input: ApplyActionInput = {
  title: "장수축하금",
  target: "노년·어르신",
  region: "인천광역시",
  district: "계양구",
  source: "인천광역시",
  sourceUrl: "https://www.incheon.go.kr/notice/123",
  updatedAt: "2026-04-22",
  eligibility: "계양구 1년 이상 거주 100세 어르신",
  benefits: "1인 100만원 (1회)",
  loanAmount: null,
  interestRate: null,
  applyMethod: "주소지 관할 동 행정복지센터에 방문",
  applyUrl: null,
  applyStart: null,
  applyEnd: null,
  contactInfo: "계양구청 노인장애인과 032-450-5388",
  description: "지급 안내",
  detailedContent: "생일 달 말일에 입금합니다.",
  selectionCriteria: null,
  requiredDocuments: null,
  repaymentPeriod: null,
  dday: null,
  isClosed: false,
};

const method = "주민센터 방문 신청. 2026년 접수 마감은 12월 18일 오후 6시이며 예산 소진 시 조기 종료됩니다.";
function renderAt(time: string, applyMethod = method) {
  const now = Date.parse("2026-12-18T" + time + "+09:00");
  const closesAt = applicationCloseTime("2026-12-18", applyMethod)!;
  return renderToStaticMarkup(
    <TimedApplyDetail {...input} closesAt={closesAt} kind="loan" applyEnd="2026-12-18" applyMethod={applyMethod}
      {...applicationStatus("2026-12-18", closesAt, now)} programId="demo" sourcePage="/loan/demo" guide={null}
      reviewCheckedAt={null} reviewReviewedAt={null} signupViewer={{ loggedIn: false, matchCount: 0 }} />
  ).replaceAll("&quot;", '"');
}

it("접수 종료 시각에 당일 표시와 앱 예약을 함께 종료한다", () => {
  const html = renderAt("18:00:00");
  expect(html.includes("마감됨")).toBe(true);
  expect(html).not.toContain("D-0");
  expect(html).toContain('"deadline":null,"closed":true');
});
it("종료 1초 전에는 신청일과 앱 마감일을 유지한다", () => {
  const html = renderAt("17:59:59");
  expect(html).toContain("D-0");
  expect(html).toContain('"deadline":"2026-12-18","closed":false');
});

it.each(["문의 12월 18일 18:00", "접수 마감 12월 17일 18:00", "접수 마감 12월 18일 25:30",
  "2025년 접수 마감은 12월 18일 오후 6시", method + method, "접수 마감 12월 18일 오후 6시 반", "접수 마감 12월 18일 18:00에서 19:00로 연장", "접수 마감 12월 18일 17시 70분",
])("다른 일정이나 모호한 시각은 사용하지 않는다 %s", text => {
  expect(applicationCloseTime("2026-12-18", text)).toBeNull();
});

it("시각이 없으면 한국 시간 다음 날 0시부터 마감한다", () => {
  const status = (iso: string) => applicationStatus("2026-12-18", null, Date.parse(iso));
  expect(status("2026-12-17T15:00:00Z")).toEqual({ isClosed: false, dday: 0 });
  expect(status("2026-12-18T14:59:59Z").isClosed).toBe(false);
  expect(status("2026-12-18T15:00:00Z").isClosed).toBe(true);
  expect(applicationStatus(null, null, Date.now()).isClosed).toBe(false);
});

it.each([["오전 12시", "00:00"], ["오후 12시 10분", "12:10"], ["18:30", "18:30"]])(
  "한국 시간 %s를 분 단위로 해석한다", (text, time) => {
    expect(applicationCloseTime("2026-12-18", "신청 마감 12월 18일 " + text))
      .toBe(Date.parse("2026-12-18T" + time + ":00+09:00"));
  });

it("열어 둔 화면은 마감 정각에 자동으로 바뀐다", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    const closesAt = Date.parse("2026-12-18T18:00:00+09:00");
    vi.setSystemTime(closesAt - 1000);
    await act(async () => root.render(
      <TimedApplyDetail {...input} kind="loan" applyEnd="2026-12-18" applyMethod={method}
        dday={0} closesAt={closesAt} programId="demo" sourcePage="/loan/demo" guide={null}
        reviewCheckedAt={null} reviewReviewedAt={null} signupViewer={{ loggedIn: false, matchCount: 0 }} />
    ));
    expect(container.textContent?.includes("D-0")).toBe(true);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(container.textContent?.includes("마감됨")).toBe(true);
    expect(container.textContent?.includes("D-0")).toBe(false);
  } finally {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
