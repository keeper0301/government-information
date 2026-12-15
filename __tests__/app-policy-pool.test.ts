import { expect, it, vi } from "vitest";
import { policyPool } from "@/lib/app-policy-pool";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ unstable_cache: (read: unknown) => read }));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => ({
    rpc,
    from() {
      const chain = {
        select: () => chain, not: () => chain, is: () => chain, or: () => chain,
        eq: () => chain, order: () => chain,
        limit: () => ({ data: Array.from({length: 60}, (_, i) => ({ id: String(i) })) }),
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
