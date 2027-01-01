import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadHomeWelfare, loadWelfarePublicListing, loadWelfareRecommendationPool, parseWelfarePage } from "@/lib/welfare-listing";

const state = vi.hoisted(() => ({ selections: [] as string[], limits: [] as number[], regions: [] as string[], order: [] as string[], failure: false }));
vi.mock("next/cache", () => ({ unstable_cache: (callback: unknown) => callback }));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => client() }));
vi.mock("@/lib/category-counts", () => ({ getPublicProgramCategoryCounts: async () => [] }));
function client() {
  const order: string[] = [];
  const query = {
    select: (value: string) => { state.selections.push(value); return query; },
    not: () => query, is: () => query, eq: () => query, ilike: () => query, contains: () => query,
    or: (value: string) => { state.regions.push(value); return query; },
    order: (value: string) => { order.push(value); state.order.push(value); return query; },
    range: async (start: number, end: number) => {
      // 마감일이 모두 비어 있으면 두 번째 조회의 원자료 순서는 달라질 수 있다.
      const rows = Array.from({ length: 21 }, (_, i) => ({ id: String(i + 1).padStart(2, "0"), apply_end: null }));
      if (start > 0) rows.reverse();
      if (order.includes("id")) rows.sort((a, b) => a.id.localeCompare(b.id));
      return { data: rows.slice(start, end + 1), count: rows.length, error: state.failure ? new Error("조회 실패") : null };
    },
    limit: async (value: number) => { state.limits.push(value); return { data: [], error: null }; },
  };
  return { from: () => query };
}
const filters = { category: "전체", region: "서울", target: "전체", age: null, search: "", page: 1 };
beforeEach(() => { state.selections = []; state.limits = []; state.regions = []; state.order = []; state.failure = false; });
describe("공개 정책과 개인 추천 조회 분리", () => {
  it("첫 마감 이후에도 검증된 포천시 대표 공고만 마지막 접수일까지 조회한다", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2027-03-31T15:00:00Z"));
      await loadWelfarePublicListing(filters);
      const filter = state.regions.join(" ");
      expect(filter).toContain("apply_end.gte.2027-04-01");
      expect(filter).toContain("id.eq.f8a186dc-6972-4dd8-bfe6-b6d3f2567acb");
      expect(filter).toContain("apply_end.eq.2027-03-31");
      expect(filter).toContain("nttNo=807649");
      expect(state.selections[0]).toContain("source_id");
      state.regions = [];
      vi.setSystemTime(new Date("2027-11-30T15:00:00Z"));
      await loadWelfarePublicListing(filters);
      expect(state.regions.join(" ")).not.toContain("nttNo=807649");
    } finally { vi.useRealTimers(); }
  });
  it.each(["abc", "0", "-1", "Infinity", "1.5", "9007199254740992"])("잘못된 페이지 번호 %s는 첫 페이지로 돌아간다", value => {
    expect(parseWelfarePage(value)).toBe(1);
  });
  it("정상적인 페이지 번호는 유지한다", () => {
    expect(parseWelfarePage("2")).toBe(2);
  });
  it.each([null, { isEmpty: true }])("추천 조건이 없으면 저장소를 조회하지 않는다", async profile => {
    expect(await loadWelfareRecommendationPool(client() as never, filters, profile as never)).toEqual([]);
    expect(state.selections).toEqual([]);
    expect(state.limits).toEqual([]);
  });
  it("공개 목록은 필요한 항목과 정확한 전체 개수를 전달한다", async () => {
    const result = await loadWelfarePublicListing(filters);
    expect(result.count).toBe(21);
    expect(state.selections[0]).not.toBe("*");
    expect(state.selections[0]).toContain("summary_short");
    expect(state.regions.join(" ")).toContain("서울");
  });
  it("조회 실패를 빈 정상 목록으로 저장하지 않는다", async () => {
    state.failure = true;
    await expect(loadWelfarePublicListing(filters)).rejects.toThrow("조회 실패");
  });
  it("관심 조건의 새 정책과 기본 마감순 정책을 각각 정렬한다", async () => {
    await loadWelfarePublicListing(filters);
    expect(state.order).toEqual(["apply_end", "id"]);
    state.order = [];
    await loadWelfarePublicListing({ ...filters, sort: "recent" });
    expect(state.order).toEqual(["created_at", "id"]);
    expect(state.regions.join(" ")).toContain("서울");
  });
  it("마감일이 없는 21건을 두 페이지로 나눌 때 중복과 누락이 없다", async () => {
    const first = await loadWelfarePublicListing(filters);
    const second = await loadWelfarePublicListing({ ...filters, page: 2 });
    expect(first.data).toHaveLength(20);
    expect(second.data).toHaveLength(1);
    expect(new Set([...first.data, ...second.data].map(row => row.id)).size).toBe(21);
  });
  it("홈의 마감순과 최신순도 각각 고유번호로 동점을 구분한다", async () => {
    await loadHomeWelfare("2027-01-01", "deadline");
    await loadHomeWelfare("2027-01-01", "recent");
    expect(state.order).toEqual(["apply_end", "id", "created_at", "id"]);
    expect(state.limits).toEqual([20, 20]);
  });
  it("프로필이 있으면 해당 지역과 전국의 추천 자료를 가져온다", async () => {
    await loadWelfareRecommendationPool(client() as never, { ...filters, region: "전체" },
      { isEmpty: false, signals: { region: "서울" } } as never);
    expect(state.limits).toEqual([100]);
    expect(state.order).toEqual(["apply_end", "id"]);
    expect(state.regions.join(" ")).toContain("전국");
    expect(state.regions.join(" ")).toContain("서울");
    for (const column of ["category", "target", "benefits", "source_code", "source_url", "summary_short", "unique_insight"]) {
      expect(state.selections[0].split(",")).toContain(column);
    }
  });
});
