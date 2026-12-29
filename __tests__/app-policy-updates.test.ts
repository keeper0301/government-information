import { it, expect, vi, beforeEach } from "vitest";
import { rankPolicies } from "@/lib/app-policy-match";
import { GET } from "@/app/api/app-policy-updates/route";
import { policyPool } from "@/lib/app-policy-pool";

const sources = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => ({
  from: () => ({ select: () => ({ in: sources }) }),
}) }));
vi.mock("@/lib/app-policy-pool", () => ({ policyPool: vi.fn() }));
const sample = { id: "18e5c339-9de6-4299-b466-0481df0c4610", title: "서울 주거", region: "서울", category: "주거",
  apply_end: null, age_tags: null, occupation_tags: null, household_tags: null, household_target_tags: null,
  income_target_level: null, published_at: "2026-12-15T00:00:00Z", created_at: new Date(Date.now() - 1000).toISOString() };
const read = (query = "region=서울&category=주거") => GET(new Request("https://www.keepioo.com/api/app-policy-updates?" + query));
beforeEach(() => {
  vi.clearAllMocks();
  sources.mockImplementation((_field, ids: string[]) => ({
    data: ids.map(id => ({ id, source_code: "bizinfo" })), error: null,
  }));
});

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

// 한 번에 수집한 공고는 등록 시각이 같을 수 있다. 지역 묶음이 먼저 들어오는 순서를 재현한다.
it.each([0, 1])("전국 공고가 지역 공고보다 %i밀리초 늦게 등록된 경우 한 건만 고른다", async 차이 => {
  const national = {
    ...sample, region: "전국", title: "전국 주거", id: "34ae2321-5677-4249-b44e-278c92180fae",
    created_at: new Date(Date.parse(sample.created_at) + 차이).toISOString(),
  };
  vi.mocked(policyPool).mockResolvedValue({ today: "2026-12-15", cards: [sample, national] });
  const expected = 차이 === 0 ? sample : national;
  expect(await (await read()).json()).toEqual({
    latest: { id: expected.id, title: expected.title, created: Date.parse(expected.created_at) },
  });
  expect(policyPool).toHaveBeenCalledWith("서울", "주거", true);
});

it("새로 저장된 지자체 사업은 신청 기간이 불명확하면 건너뛰고 다음 후보를 고른다", async () => {
  const next = { ...sample, id: "11111111-1111-1111-1111-111111111111", apply_end: "2026-12-21",
    created_at: new Date(Date.now()-60000).toISOString() };
  vi.mocked(policyPool).mockResolvedValue({ today: "2026-12-15", cards: [sample,next] });
  sources.mockResolvedValueOnce({data:[{id:sample.id,source_code:"local-welfare"}]});
  expect((await (await read()).json()).latest.id).toBe(next.id);
  expect(sources).toHaveBeenCalledTimes(1);
});

it("수집처 확인 실패는 다음 검사에서 재시도한다", async () => {
  vi.mocked(policyPool).mockResolvedValue({ today:"2026-12-15", cards:[sample] });
  sources.mockResolvedValueOnce({error:{message:"조회 실패"}});
  expect((await read()).status).toBe(503);
});

it.each([
  ["c81c38c8-37bb-4a32-a36a-9b92a34d2f67", "[비수도권] 2026년 메인비즈 현장방문 맞춤 코칭 안내"],
  ["ffbfe4cc-1ac6-4f1f-8ec5-316234c24ae5", "[비수도권] 2026년 재직자 AI 실무 교육 안내 및 교육생 모집"],
])("전국 표시가 잘못된 행사는 수도권에 알리지 않는다 %s", async (id, title) => {
  const card = { ...sample, id, title, region: "전국", apply_end: "2026-12-31" };
  vi.mocked(policyPool).mockResolvedValue({today:"2026-12-15",cards:[card]});
  for (const region of ["서울","경기","인천","전국"]) {
    expect((await (await read("region="+region)).json()).latest).toBeNull();
  }
  expect((await (await read("region=부산")).json()).latest.title).toBe(title);
  const [item] = rankPolicies([card], {지역:"부산"}, "2026-12-15");
  expect(item.reasons).toEqual(["부산"]);
  expect(item.card.region).not.toBe("전국");
  expect(card.region).toBe("전국");
  card.region = "인천,부산";
  expect((await (await read("region=인천")).json()).latest.title).toBe(title);
});

it.each(["2026-01-06T00:00:00Z", "2026-12-08T14:59:59Z", "2026-12-15T15:00:00Z", "오류", null])(
  "새로 수집해도 게시일이 오래됐거나 불명확하면 다음 공고를 고른다 %s", async published_at => {
    const next = { ...sample, id: "11111111-1111-1111-1111-111111111111",
      published_at: "2026-12-08T15:00:00Z", created_at: new Date(Date.now() - 60000).toISOString() };
    const first = { ...sample, published_at, apply_start: "2026-12-14", apply_end: "2026-12-31" };
    vi.mocked(policyPool).mockResolvedValue({ today: "2026-12-15", cards: [first, next] });
    expect((await (await read()).json()).latest.id).toBe(next.id);
  });

it.each([
  [null, "2026-12-09", "2026-12-31", true],
  [null, "2026-12-08", "2026-12-31", false],
  [null, "2026-12-16", "2026-12-31", false],
  [null, "2026-12-12", null, false],
  ["2026-01-06T00:00:00Z", "2026-12-12", "2026-12-31", false],
] as const)("창업 공고의 접수 시작 근거를 구별한다 %s %s %s", async (published_at, apply_start, apply_end, allowed) => {
  const card = { ...sample, published_at, apply_start, apply_end, intakeVerified: true };
  vi.mocked(policyPool).mockResolvedValue({ today: "2026-12-15", cards: [card] });
  expect((await (await read()).json()).latest).toEqual(allowed ? {
    id: sample.id, title: "[접수 시작] " + sample.title, created: Date.parse(sample.created_at),
  } : null);
});

it("접수가 끝난 신규 공고는 건너뛰고 다음 후보를 알린다", async () => {
  const now = Date.parse("2026-12-15T17:00:00+09:00");
  vi.useFakeTimers().setSystemTime(now);
  try {
    const first = {...sample, apply_end:"2026-12-15", closesAt:now, created_at:new Date(now - 1000).toISOString()};
    const second = {...first, id:"11111111-1111-1111-1111-111111111111", closesAt:now + 1000, created_at:new Date(now - 2000).toISOString()};
    vi.mocked(policyPool).mockResolvedValue({today:"2026-12-15", cards:[first, second]});
    expect((await (await read()).json()).latest.id).toBe(second.id);
  } finally { vi.useRealTimers(); }
});
