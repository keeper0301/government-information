import { expect, it, vi } from "vitest";
import { policyPool } from "@/lib/app-policy-pool";

const rows = vi.hoisted(() => vi.fn());
const filters = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ unstable_cache: (read: unknown) => read }));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => ({
    rpc,
    from() {
      const chain = {
        select: () => chain, not: () => chain, is: () => chain, or: () => chain,
        filter: (...args: string[]) => { filters(...args); return chain; },
        eq: () => chain, order: () => chain,
        limit: () => ({ data: rows() ?? Array.from({length: 60}, (_, i) => ({ id: String(i) })) }),
        in: () => ({ data: [{ id: "1" }, { id: "student", occupation_tags: ["대학생"] }] }),
      };
      return chain;
    },
  }),
}));

it("최신 60건에 없던 대표 정책을 중복 없이 보완한다", async () => {
  rpc.mockResolvedValueOnce({ data: [{ id: "1" }, { id: "student" }] });
  const { cards } = await policyPool("", "");
  expect(cards).toHaveLength(61);
  expect(cards.at(-1)?.id).toBe("student");
  expect(rpc).toHaveBeenCalledWith("app_policy_examples", { area_prefixes: [], field_name: "" });
});

it("보완 조회 실패를 추천 결과 없음으로 표시하지 않는다", async () => {
  rpc.mockResolvedValueOnce({ error: { message: "조회 실패" } });
  await expect(policyPool("서울", "주거")).rejects.toThrow();
});

it("신규 알림에서는 대표 정책을 추가 조회하지 않는다", async () => {
  rpc.mockClear();
  await policyPool("서울", "주거", true);
  expect(rpc).not.toHaveBeenCalled();
});

it("신규 정책 알림은 쉼표 다음의 지역도 조회한다", async () => {
  filters.mockClear();
  await policyPool("울산", "", true);
  expect(filters).toHaveBeenCalledWith("region", "match", "(^|,)[[:space:]]*(울산광역시|울산)");
});

it.each([true, false])("기업마당 일정이 비면 마감 공고를 걸러 내고 원자료는 전달하지 않는다 (알림 %s)", async latest => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-15T00:01:00+09:00"));
    const base = { source_code: "bizinfo", apply_start: null, apply_end: null,
      period: "2026-06-29 ~ 2026-12-14", primary_period: null };
    rows.mockReturnValueOnce([
      { ...base, id: "함안" },
      { ...base, id: "오늘", period: "2026-12-01 ~ 2026-12-15" },
      { ...base, id: "정정", apply_end: "2026-12-31" },
      { ...base, id: "다른기관", source_code: "local-welfare" },
      { ...base, id: "상시", primary_period: "상시" },
    ]);
    const { cards } = await policyPool("", "", latest);
    expect(cards.map(card => card.id)).toEqual(["오늘", "정정", "다른기관", "상시"]);
    expect(cards[0]).toEqual({ id: "오늘", apply_start: "2026-12-01", apply_end: "2026-12-15" });
    expect(cards[1].apply_end).toBe("2026-12-31");
    expect(cards[2].apply_end).toBeNull();
    expect(cards[3].apply_end).toBeNull();
  } finally { vi.useRealTimers(); }
});
