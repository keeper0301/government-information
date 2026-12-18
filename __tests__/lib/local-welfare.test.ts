import { afterEach, expect, it, vi } from "vitest";
import { officialUrl } from "@/lib/collectors/local-welfare-source";
import { localAgeTags, mapCategory } from "@/lib/collectors/local-welfare";
import { runOneCollector } from "@/lib/collectors";

afterEach(() => { vi.unstubAllGlobals(); });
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
    in: async (field: string) => ({ data: field === "source_id" ? [{
      source_id: "WLF00005512", title: "지원 (서울특별시)", region: "서울특별시",
      source_url: officialUrl("WLF00005512"), age_tags: ["노년"],
    }] : [] }), upsert,
  };
  const db = { from: (table: string) => table === "source_fetch_log" ? { ...chain, upsert: async () => ({}) } : chain };
  const result = await runOneCollector(db as never, {
    enabled: () => true, sourceCode: "local-welfare",
    async *fetch() {
      vi.stubGlobal("fetch", async () => new Response(JSON.stringify(JSON.stringify({
        wlfareInfoId: "WLF00005950", wlfareInfoReldBztpCd: "02", wlfareInfoNm: "교육",
        addr: "서울특별시", wlfareSprtBnftCn: "교육비 지원",
      })).slice(1, -1)));
      for (const sourceId of ["WLF00005512", "WLF00005950"])
        yield { sourceCode: "local-welfare", sourceId, table: "welfare", region: "서울특별시",
          title: sourceId === "WLF00005512" ? "지원 (서울특별시)" : "교육 (서울특별시)",
          sourceUrl: officialUrl(sourceId) };
    },
  } as never);
  expect(result.collected).toBe(2);
  expect(upsert.mock.calls[0][0][0].age_tags).toEqual(["노년"]);
  expect(upsert).toHaveBeenCalledTimes(1);
  expect(upsert.mock.calls[0][0].map((row: {source_id:string}) => row.source_id)).toEqual(["WLF00005512", "WLF00005950"]);
});

it("기존 사업번호에 다른 관할이 들어오면 덮어쓰지 않는다", async () => {
  const upsert = vi.fn().mockResolvedValue({});
  const chain = {
    select: () => chain, eq: () => chain, maybeSingle: async () => ({}),
    in: async (field: string) => ({ data: field === "source_id"
      ? [{ source_id: "WLF00001200", title: "보험료 지원 (경기도 부천시)", region: "경기도 부천시" }] : [] }),
    upsert,
  };
  const db = { from: (table: string) => table === "source_fetch_log" ? { ...chain, upsert: async () => ({}) } : chain };
  const result = await runOneCollector(db as never, {
    enabled: () => true, sourceCode: "local-welfare",
    async *fetch() {
      yield { sourceCode: "local-welfare", sourceId: "WLF00001200", table: "welfare",
        title: "보험료 지원 (부산광역시 강서구)", region: "부산광역시 강서구",
        sourceUrl: "https://www.bokjiro.go.kr/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do?wlfareInfoId=WLF00001200&wlfareInfoReldBztpCd=02" };
    },
  } as never);
  expect(upsert).not.toHaveBeenCalled();
  expect(result.skipped).toBe(1);
});

it("설명 중 고령화와 연령 상한은 노년층 대상 근거가 아니다", () => {
  expect(localAgeTags("중장년 재취업", "", "고령화와 조기은퇴, 45세 이상 65세 미만")).toEqual(["중장년"]);
  expect(localAgeTags("전입 지원", "", "저출산·고령화에 대응")).not.toContain("노년");
  expect(localAgeTags("긴급돌봄", "", "6-65세 미만 장애인")).not.toContain("노년");
  expect(localAgeTags("노인 급식", "", "고령화 대응")).toContain("노년");
  expect(localAgeTags("조기은퇴자 재취업", "은퇴자", "고령화 대응")).toContain("노년");
  expect(localAgeTags("교통 지원", "65세 이상", "고령화 대응")).toContain("노년");
});
