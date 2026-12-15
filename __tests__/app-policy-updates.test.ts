import { it, expect, vi, beforeEach } from "vitest";
import { GET } from "@/app/api/app-policy-updates/route";
import { policyPool } from "@/lib/app-policy-pool";

vi.mock("@/lib/app-policy-pool", () => ({ policyPool: vi.fn() }));
const sample = { id: "18e5c339-9de6-4299-b466-0481df0c4610", title: "서울 주거", region: "서울", category: "주거",
  apply_end: null, age_tags: null, occupation_tags: null, household_tags: null, household_target_tags: null,
  income_target_level: null, created_at: new Date(Date.now() - 1000).toISOString() };
const read = (query = "region=서울&category=주거") => GET(new Request("https://www.keepioo.com/api/app-policy-updates?" + query));
beforeEach(() => vi.clearAllMocks());

it("지역·분야 외의 잘못된 필터는 조회하지 않는다", async () => {
  for (const q of ["", "region=서울,부산", "region=서울&category=아무거나"]) expect((await read(q)).status).toBe(400);
  expect(policyPool).not.toHaveBeenCalled();
});
it("신규 한 건의 제목과 번호 및 등록 시각만 보낸다", async () => {
  vi.mocked(policyPool).mockResolvedValue({ today: "2026-12-15", cards: [sample,
    { ...sample, id: "11111111-1111-1111-1111-111111111111", created_at: new Date(Date.now() - 60000).toISOString() }] });
  expect(await (await read()).json()).toEqual({ latest: { id: sample.id, title: sample.title, created: Date.parse(sample.created_at) } });
});
it.each([{ region: "부산" }, { apply_end: "2026-12-14" }, { category: "양육" }, { created_at: "2020-01-01" },
  { created_at: "2099-01-01" }, { id: "잘못된 번호" }])("지난 정책과 잘못된 후보를 제외한다 %j", async change => {
  vi.mocked(policyPool).mockResolvedValue({ today: "2026-12-15", cards: [{ ...sample, ...change }] });
  expect(await (await read()).json()).toEqual({ latest: null });
});
it("조회 실패를 새 정책 없음으로 처리하지 않는다", async () => {
  vi.mocked(policyPool).mockRejectedValue(new Error("조회 실패"));
  expect((await read()).status).toBe(503);
});
