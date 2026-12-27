import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import { searchAll } from "@/lib/search";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => createClient("https://search.invalid", "test-only", {
    auth: { persistSession: false }, global: { fetch: send },
  }),
}));
vi.mock("@/lib/programs", () => ({
  welfareToDisplay: (row: unknown) => row,
  loanToDisplay: (row: unknown) => row,
}));

// 실제 조회 도구가 보낸 조건으로만 대표 자료를 판단한다. 외부 통신은 하지 않는다.
const rows = [
  { id: "옛주소", title: "포천시 다자녀 포천 쌀", main: "대표" },
  { id: "대표", title: "다자녀 포천 쌀" },
  { id: "별개", title: "다자녀 포천 쌀" },
  { id: "서로연결1", title: "포천 쌀", main: "서로연결2" },
  { id: "서로연결2", title: "포천 쌀", main: "서로연결1" },
  { id: "비공개연결", title: "포천 쌀", main: "비공개" },
  { id: "제외출처연결", title: "포천 쌀", main: "이전출처" },
  { id: "비공개", title: "포천 쌀", hidden: true },
  { id: "이전출처", title: "포천 쌀", legacy: true },
];

beforeEach(() => {
  send.mockReset().mockImplementation(async (url: string) => {
    const p = new URL(url).searchParams;
    const matches = (title: string, prefix: string) => p.getAll(prefix + "or")
      .every(filter => title.includes(filter.split("%")[1]));
    const found = rows.filter(row => {
      if (row.hidden || row.legacy || !matches(row.title, "")) return false;
      if (p.get("main") !== "is.null") return true;
      const target = rows.find(other => other.id === row.main);
      if (!target || (target.main && p.get("main.duplicate_of_id") === "is.null")) return true;
      if (target.hidden && p.get("main.is_hidden") === "eq.false") return true;
      if (target.legacy && p.get("main.source_code")?.includes("legacy")) return true;
      return !matches(target.title, "main.");
    });
    return new Response(JSON.stringify(found.slice(0, Number(p.get("limit")))), {
      headers: { "Content-Range": "0-0/" + found.length },
    });
  });
});

it.each(["welfare", "loan"] as const)("%s 검색에서 한도와 전체 건수 계산 전에 중복만 제외한다", async type => {
  const results = await searchAll("포천 쌀", {
    types: [type], includeCount: true, welfareLimit: 2, loanLimit: 2, sort: "deadline",
  });
  expect(results[type].map(row => row.id)).toEqual(["대표", "별개"]);
  expect(results.total).toBe(6);
  expect(send).toHaveBeenCalledTimes(1);
  const params = new URL(send.mock.calls[0][0]).searchParams;
  expect(params.get("select")).toContain("main:duplicate_of_id()");
  expect(params.get("main.source_code")).toEqual(params.get("source_code"));
  expect(params.get("order")).toBe("apply_end.asc.nullslast");
  expect(params.getAll("main.or")).toEqual(params.getAll("or"));
  expect(params.getAll("or")).toHaveLength(2);
});

it("자동완성에서 잘못된 연결의 양쪽과 비공개·제외 출처에 연결된 공개 자료를 남긴다", async () => {
  const result = await searchAll("포천 쌀", { types: ["welfare"] });
  expect(result.welfare.map(row => row.id)).toEqual([
    "대표", "별개", "서로연결1", "서로연결2", "비공개연결", "제외출처연결",
  ]);
  expect(result.total).toBe(6);
});

it("옛 주소에만 있는 검색어로도 찾을 수 있다", async () => {
  const result = await searchAll("포천시", { types: ["welfare"] });
  expect(result.welfare.map(row => row.id)).toEqual(["옛주소"]);
});
