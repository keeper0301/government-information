import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import WelfarePage from "@/app/welfare/page";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/personalization/load-profile", () => ({ loadUserProfile: async () => null }));
vi.mock("@/lib/welfare-listing", () => ({
  parseWelfarePage: () => 1,
  loadWelfarePublicListing: async () => ({
    data: [], count: 0, categoryCounts: [{ category: "교육", n: 5 }],
  }),
}));
vi.mock("@/app/welfare/filter-bar", () => ({ FilterBar: () => <select aria-label="지역" /> }));
vi.mock("@/components/policy/saved-policy-searches", () => ({ SavedPolicySearches: () => null }));

it("지역과 결과 건수를 안내보다 먼저 보여주고 검색과 빈 결과를 접지 않는다", async () => {
  const page = await WelfarePage({ searchParams: Promise.resolve({ region: "서울", category: "교육" }) });
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(page);
  expect(host.querySelector("h1")?.textContent).toContain("서울");
  const first = host.querySelector("main > section");
  expect(first?.textContent).toContain("0개의 프로그램");
  const folded = host.querySelectorAll("details:not([open])");
  expect(folded[0]?.textContent).toContain("대상 조건 먼저 확인");
  expect(folded[1]?.textContent).toContain("지역과 검색 조건을 적용하기 전 전체 건수");
  expect(folded[1]?.querySelector("summary")?.textContent).toContain("교육");
  expect(folded[1]?.querySelector("a")?.getAttribute("href")).toContain("region=%EC%84%9C%EC%9A%B8");
  expect(host.querySelector("input[name=q]")).not.toBeNull();
  expect(host.querySelector("details input[name=q]")).toBeNull();
  expect(host.querySelector("main")?.textContent).toContain("검색 결과가 없습니다");
  expect(host.querySelector("details select")).toBeNull();
});

it("주소의 임의 문구를 지역명이나 분야명으로 강조하지 않는다", async () => {
  const page = await WelfarePage({ searchParams: Promise.resolve({ region: "임의지역", category: "임의분야" }) });
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(page);
  expect(host.querySelector("h1")?.textContent).toBe("복지 지원사업");
  expect(host.querySelectorAll("summary")[1]?.textContent).not.toContain("임의분야");
});
