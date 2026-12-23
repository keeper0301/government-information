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
        select: () => chain, not: () => chain, is: () => chain, or: (rule: string) => { filters(rule); return chain; },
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

it.each([true,false])("지역명이 달라도 복지로 번호가 같으면 상세 자료를 우선한다 %s", async latest => {
  const base = { source_code: "local-welfare", title: "수강권", region: "충북", apply_end: null };
  rows.mockReturnValueOnce([
    { ...base, id: "요약", source_id: "WLF00005950", region: "충청북도교육청" },
    { ...base, id: "상세", serv_id: "WLF00005950" },
    { ...base, id: "별개", source_id: "WLF00005951" },
    { ...base, id: "다른회차", source_id: "WLF00005950", apply_end: "2099-01-01" },
  ]);
  const { cards } = await policyPool("", "", latest);
  expect(cards.map(row => row.id)).toEqual(["상세", "별개", "다른회차"]);
  expect(cards[0]).not.toHaveProperty("serv_id");
  expect(cards[1]).not.toHaveProperty("source_id");
});

it("사업 번호가 같아도 사업명이 바뀐 경우 최신 명칭을 옛 글로 덮지 않는다", async () => {
  const base = { source_code: "local-welfare", apply_end: null };
  rows.mockReturnValueOnce([
    { ...base, title: "올해 변경 사업", id: "최근", source_id: "WLF00005950" },
    { ...base, title: "지난 사업", id: "이전", serv_id: "WLF00005950" },
  ]);
  expect((await policyPool("", "")).cards.map(row => row.id)).toEqual(["최근"]);
});
it.each([true,false])("지난 행사를 제외하고 행사일을 접수일로 쓰지 않는다 %s",async latest=>{
  const event = {source_code:"smes",apply_start:null,apply_end:null};
  rows.mockReturnValueOnce([
    {...event,id:"past",event_period:"20201001 ~ 20201002"},
    {...event,id:"invalid",event_period:"20200230 ~ 20200230"},
    {...event,id:"future",event_period:"20990101 ~ 20990202"},
    {...event,id:"other",source_code:"bizinfo",event_period:"20201001 ~ 20201002"}
  ]);
  const {cards}=await policyPool("전국","",latest);
  expect(cards.map(c=>c.id)).toEqual(["invalid","future","other"]);
  expect(cards[1].apply_end).toBeNull();
  expect(cards[1]).not.toHaveProperty("event_period");
});

it("알림만 한국 날짜 기준 7일로 먼저 거르고 창업 접수 근거를 구별한다", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-01-02T00:01:00+09:00"));
    const base = { id: "창업", source_code: "kstartup", apply_start: "2025-12-30",
      apply_end: "2026-01-05", published_at: null };
    filters.mockClear();
    rows.mockReturnValueOnce([base]);
    const normal = await policyPool("", "");
    expect(normal.cards[0]).not.toHaveProperty("published_at");
    expect(normal.cards[0]).not.toHaveProperty("intakeVerified");
    expect(filters).not.toHaveBeenCalledWith(expect.stringContaining("published_at"));
    rows.mockReturnValueOnce([base, { ...base, id: "행사", source_code: "smes" }]);
    const alerts = await policyPool("", "", true);
    expect(filters).toHaveBeenCalledWith(expect.stringContaining("published_at.gte.2025-12-27T00:00:00"));
    expect(alerts.cards[0]).toMatchObject({ published_at: null, intakeVerified: true });
    expect(alerts.cards[1]).not.toMatchObject({ intakeVerified: true });
  } finally { vi.useRealTimers(); }
});
