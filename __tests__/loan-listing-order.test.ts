import { expect, it, vi } from "vitest";
import LoanPage from "@/app/loan/page";

vi.mock("@/lib/category-counts", () => ({ getProgramCategoryCounts: async () => [] }));
vi.mock("@/lib/personalization/load-profile", () => ({ loadUserProfile: async () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: makeQuery }) }));

// 목록과 맞춤 추천은 서로 다른 조회다. 각 조회가 잘리기 직전까지의 정렬을 기록한다.
const calls: { order: unknown[]; range?: number[]; limit?: number }[] = [];
function makeQuery() {
  const order: unknown[] = [];
  const query = {
    select: () => query, not: () => query, is: () => query, or: () => query,
    order: (key: string, options?: { ascending?: boolean; nullsFirst?: boolean }) => {
      order.push([key, options?.ascending ?? true, options?.nullsFirst]);
      return query;
    },
    range: (start: number, end: number) => {
      calls.push({ order: [...order], range: [start, end] });
      return { data: [], count: 43 };
    },
    limit: (limit: number) => {
      calls.push({ order: [...order], limit });
      return { data: [] };
    },
  };
  return query;
}

it("경기 금융상품 2페이지와 추천 후보 모두 마감일이 같으면 고유번호순으로 자른다", async () => {
  await LoanPage({ searchParams: Promise.resolve({ region: "경기", page: "2" }) });
  const order = [["apply_end", true, false], ["id", true, undefined]];
  expect(calls).toEqual([{ order, range: [20, 39] }, { order, limit: 100 }]);
});
