import { expect, it, vi } from "vitest";
import { mapCategory } from "@/lib/collectors/local-welfare";
import { runOneCollector } from "@/lib/collectors";

it.each(["대구시교육청", "충청북도교육청"])("%s 자유수강권은 교육으로 분류한다", name => {
  expect(mapCategory("주거, 교육, 보호·돌봄", name + " 방과후학교 자유수강권 지원")).toBe("교육");
  expect(mapCategory("주거, 교육", "주택 지원")).toBe("주거");
});

it.each([false, true])("옛 번호가 있거나 대조에 실패하면 새 글을 만들지 않는다 %s", failed => {
  const upsert = vi.fn().mockResolvedValue({});
  const chain = {
    select: () => chain, eq: () => chain, maybeSingle: async () => ({}),
    in: async () => failed ? { error: new Error("조회 실패") } : { data: [{ serv_id: "WLF00005512" }] },
    upsert,
  };
  const db = { from: (table: string) => table === "source_fetch_log" ? { ...chain, upsert: async () => ({}) } : chain };
  return runOneCollector(db as never, {
    enabled: () => true, sourceCode: "local-welfare",
    async *fetch() { yield { sourceCode: "local-welfare", sourceId: "WLF00005512", table: "welfare", title: "지원" }; },
  } as never).then(result => {
    expect(upsert).not.toHaveBeenCalled();
    if (failed) expect(result.error).toBeTruthy();
    else expect(result.skipped).toBe(1);
  });
});

it("중복이 없는 새 번호와 기존 수집 번호는 정상 갱신한다", async () => {
  const upsert = vi.fn().mockResolvedValue({});
  const chain = {
    select: () => chain, eq: () => chain, maybeSingle: async () => ({}),
    in: async (field: string) => ({ data: [{ [field]: "WLF00005512" }] }), upsert,
  };
  const db = { from: (table: string) => table === "source_fetch_log" ? { ...chain, upsert: async () => ({}) } : chain };
  const result = await runOneCollector(db as never, {
    enabled: () => true, sourceCode: "local-welfare",
    async *fetch() {
      for (const sourceId of ["WLF00005512", "WLF00005950"])
        yield { sourceCode: "local-welfare", sourceId, table: "welfare", title: "지원" };
    },
  } as never);
  expect(result.collected).toBe(2);
  expect(upsert).toHaveBeenCalledTimes(1);
  expect(upsert.mock.calls[0][0].map((row: {source_id:string}) => row.source_id)).toEqual(["WLF00005512", "WLF00005950"]);
});
