import { Children, isValidElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import WelfarePage from "@/app/welfare/[id]/page";
import LoanPage from "@/app/loan/[id]/page";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => {
  const query = { select: () => query, not: () => query, eq: () => query,
    single: async () => ({ data: { id: "demo", source_code: "bizinfo", title: "지원 공고",
      description: "", apply_start: null, apply_end: null } }) };
  return query;
} }) }));
vi.mock("@/lib/programs", () => ({ calcDday: () => null, getRelatedPrograms: async () => [] }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, "", "/");
});

// 두 상세 페이지에서 실제로 사용하는 상단 이동 영역만 렌더링한다.
async function openDetail(type: "loan" | "welfare", from: string) {
  history.replaceState(null, "", "/" + type + "/demo");
  vi.spyOn(document, "referrer", "get").mockReturnValue(from);
  const page = await (type === "loan" ? LoanPage : WelfarePage)({ params: Promise.resolve({ id: "demo" }) });
  const nav = Children.toArray(page.props.children)
    .flatMap(child => isValidElement<{ children?: ReactNode }>(child) ? Children.toArray(child.props.children) : [])
    .find(child => isValidElement(child) && child.type === "nav");
  expect(nav).toBeDefined();
  const server = renderToStaticMarkup(nav);
  expect(server).toContain('href="/' + type + '"');
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    flushSync(() => root.render(nav));
    const link = container.querySelector("a")!;
    return { href: link.getAttribute("href"), label: link.textContent };
  } finally {
    root.unmount();
  }
}

it.each(["welfare", "loan"] as const)("%s 상세에서 지역·대상·분야·검색어와 페이지를 복원한다", async type => {
  const params = new URLSearchParams({ region: "경기", target: "청년", category: "창업", q: "창업 & 교육", page: "3" });
  if (type === "welfare") { params.set("age", "청년"); params.set("sort", "recent"); }
  const path = "/" + type + "?" + params;
  const result = await openDetail(type, location.origin + path + "&next=evil#fragment");
  expect(result.href).toBe(path + "#program-demo");
  expect(result.label).toContain("목록");
});

it.each(["", "https://outside.example/welfare?region=경기", location.origin + "/loan?page=3",
  location.origin + "/welfare/demo", location.origin + "/welfare?next=evil", "잘못된 주소"])(
  "직접 접속·외부 유입·다른 경로에서는 기본 목록만 연다 (%s)", async from => {
    expect((await openDetail("welfare", from)).href).toBe("/welfare");
  });

it("금융 목록에서 지원하지 않는 조건과 중복 페이지를 전달하지 않는다", async () => {
  const result = await openDetail("loan", location.origin + "/loan?page=2&page=3&age=25&sort=recent");
  expect(result.href).toBe("/loan");
});

it("새 문서를 열지 않고 다른 상세로 이동하면 과거 목록 조건을 재사용하지 않는다", async () => {
  vi.stubGlobal("performance", {
    now: performance.now.bind(performance),
    getEntriesByType: () => [{ name: location.origin + "/loan/other" }],
  });
  expect((await openDetail("loan", location.origin + "/loan?page=3")).href).toBe("/loan");
});

it("잘못된 페이지와 정렬만 버리고 정상 지역은 보존한다", async () => {
  const result = await openDetail("welfare", location.origin + "/welfare?page=-1&region=경기&sort=invalid");
  expect(result.href).toBe("/welfare?" + new URLSearchParams({ region: "경기" }) + "#program-demo");
});

it("조건 없는 전체 목록에서도 읽던 공고를 지정한다", async () => {
  expect((await openDetail("loan", location.origin + "/loan")).href).toBe("/loan#program-demo");
});
