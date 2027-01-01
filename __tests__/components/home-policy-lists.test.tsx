import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HomePolicyLists } from "@/components/home-policy-lists";

vi.mock("@/lib/personalization/load-profile", () => ({ loadUserProfile: async () => null }));
vi.mock("@/components/home-recommend-auto", () => ({ HomeRecommendAuto: async () => null }));
const queries = vi.hoisted(() => ({ list: vi.fn(), popular: vi.fn() }));
vi.mock("@/lib/welfare-listing", () => ({ loadHomeWelfare: queries.list }));
vi.mock("@/lib/popular-picks", () => ({ getPopularPicks: queries.popular }));

it("마감·중복을 걸러내고 서로 다른 금융과 복지 주소를 보존한다", async () => {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const due = { id: "a", title: "오늘 접수", apply_end: today };
  queries.list.mockResolvedValueOnce([due, { id: "b", title: "새 공고", apply_end: null },
    { id: "c", title: "지난 공고", apply_end: "2020-01-01" }]).mockResolvedValueOnce([due]);
  queries.popular.mockResolvedValueOnce([{ id: "a", title: "금융상품", kind: "loan" }]);
  const html = renderToStaticMarkup(await HomePolicyLists());
  expect(html.match(/오늘 접수/g)).toHaveLength(1);
  expect(html).toContain("새 공고");
  expect(html).toContain("/welfare/a");
  expect(html).toContain("/loan/a");
  expect(html).not.toContain("지난 공고");
});

it("일부 조회가 실패해도 다른 정책과 전체 목록을 유지한다", async () => {
  queries.list.mockRejectedValue(new Error("연결 실패"));
  queries.popular.mockResolvedValueOnce([{ id: "p", title: "인기 공고", kind: "welfare" }]);
  const html = renderToStaticMarkup(await HomePolicyLists());
  expect(html).toContain("인기 공고");
  expect(html).toContain("다시");
  expect(html).toContain("/welfare?sort=recent");
});
