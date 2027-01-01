import { beforeEach, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { readPublicRegionCounts } from "@/lib/public-home-data";
import { countRegion, loadWelfarePublicListing } from "@/lib/welfare-listing";
import { POLICY_REGIONS } from "@/lib/policy-directory";

const send = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/category-counts", () => ({ getPublicProgramCategoryCounts: async () => [] }));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => client }));
const client = createClient("https://test.invalid", "test", {
  auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: send },
});
const day = "2027-01-01";
const integrated = "전남광주통합특별시";
const groups = [[null, 1], ["전국", 3], ["경기도 광주시", 24], ["경기 광주시", 2],
  ["광주광역시", 5], ["전남광주통합특별시 목포시", 9], ["경기@경북@전남광주", 1]];
const reply = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
beforeEach(() => {
  send.mockReset();
  send.mockImplementation(async (_url, init) => new Response(init.method === "HEAD" ? null : "[]",
    { headers: { "content-range": "0-6/7" } }));
});

it("단일 집계로 모든 지도 버튼을 채우고 복수 지역과 전국을 구분한다", async () => {
  send.mockResolvedValueOnce(reply({ day, groups, total: 45 }));
  const counts = await readPublicRegionCounts(day);
  expect(send).toHaveBeenCalledTimes(1);
  expect(String(send.mock.calls[0][0])).toContain("/rpc/public_welfare_region_groups");
  expect(Object.keys(counts)).toEqual(POLICY_REGIONS);
  expect(counts).toMatchObject({ 경기: 27, 경북: 1, [integrated]: 15, 전국: 4, 서울: 0 });
});

it.each([integrated, "광주", "광주·전남", "광주전남", "경기", "전남"])(
  "%s 목록과 개별 집계는 같은 광주시 제외 조건을 쓴다", async region => {
    await countRegion(client, region, day);
    await loadWelfarePublicListing({ region, category: "전체", target: "전체", age: null, search: "", page: 1 });
    const filters = send.mock.calls.map(([url]) => new URL(url).searchParams.get("region"));
    expect(filters).toHaveLength(2);
    expect(filters[0]).toBe(filters[1]);
    if (region === "경기" || region === "전남") expect(filters[0]).toBeNull();
    else expect(filters[0]).toMatch(/^not\.imatch\./);
  },
);

it.each([{ day, groups, total: 46 }, { day, groups: [] }, { day, groups: [["경기", -1]] },
  { day, groups: [["서울", 2], ["서울", 3]] }, { day: "2026-12-31", groups }, null])(
  "비어 있거나 잘못된 응답은 0으로 저장하지 않고 개별 조회한다", async bad => {
    send.mockResolvedValueOnce(reply(bad));
    const counts = await readPublicRegionCounts(day);
    expect(send).toHaveBeenCalledTimes(18);
    expect(counts.경기).toBe(7);
  },
);

it("일괄 조회와 서울 조회가 실패해도 나머지 숫자를 보존한다", async () => {
  // 동시에 조회하므로 요청 순서 대신 지역 이름으로 장애를 지정합니다.
  send.mockResolvedValueOnce(new Response("{}", { status: 400 }))
    .mockImplementation(async url => new URL(url).searchParams.getAll("or").join().includes("서울")
      ? new Response("{}", { status: 403 })
      : new Response(null, { headers: { "content-range": "0-6/7" } }));
  const counts = await readPublicRegionCounts(day);
  expect(send).toHaveBeenCalledTimes(18);
  expect(counts.서울).toBeUndefined();
  expect(Object.keys(counts)).toHaveLength(POLICY_REGIONS.length - 1);
  expect(counts.경기).toBe(7);
});
