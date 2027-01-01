import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWithTimeout, portalPage, runOneCollector } from "@/lib/collectors";

describe("fetchWithTimeout", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("retries transient fetch failures before throwing", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    vi.stubGlobal("fetch", fetchMock);

    const res = await fetchWithTimeout("https://example.com/api", {
      retries: 2,
      retryDelayMs: 0,
    });

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("throws the last error after retry budget is exhausted", async () => {
    const lastError = new TypeError("fetch failed after retries");
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockRejectedValueOnce(lastError);

    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchWithTimeout("https://example.com/api", {
        retries: 1,
        retryDelayMs: 0,
      }),
    ).rejects.toBe(lastError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it.each(["bokjiro","kinfa","fsc","employment","smes","loans-mss","kstartup","gov24"])(
  "%s 수집 오류와 인증 정보는 분리하고 제한 시 중단한다", async name => {
    const collector = (await import(`../../../lib/collectors/${name}.ts`)).default;
    try {
      for (const status of [400,503,200,429]) {
        const get = vi.fn(async () => new Response("<errMsg>오류</errMsg><returnReasonCode>10</returnReasonCode>비밀값", {status}));
        vi.stubGlobal("fetch",get);
        const attempt = collector.fetch({}).next();
        await expect(attempt).rejects.toThrow(status === 429 ? /429/ : /오류|실패/);
        await expect(attempt).rejects.not.toThrow(/비밀값/);
        expect(get).toHaveBeenCalledTimes(1);
      }
    } finally { vi.unstubAllGlobals(); }
  });

it("중기부 담당 부서를 지원 대상으로 쓰지 않고 기존 신청 정보는 보존한다", async () => {
  const {default: collector} = await import("@/lib/collectors/loans-mss");
  const xml = "<totalCount>1</totalCount><item><title>소상공인 고용보험료 지원사업</title>" +
    "<writerPosition>소상공인경영안정지원과</writerPosition>" +
    "<viewUrl>https://www.mss.go.kr/site/smba/ex/bbs/View.do?cbIdx=310&amp;bcIdx=1064384</viewUrl></item>";
  const write = vi.fn(async () => ({error:null}));
  const log = {select:()=>log, eq:()=>log, maybeSingle:async()=>({data:null}), upsert:vi.fn()};
  vi.stubGlobal("fetch",async()=>new Response(xml));
  try {
    const table = {upsert:write, select:()=>table, eq:()=>table, in:async()=>({data:[],error:null})};
    await runOneCollector({from:(name:string)=>name==="source_fetch_log"?log:table} as never,
      {...collector,enabled:()=>true});
    expect(write).toHaveBeenCalledWith([expect.objectContaining({target:expect.stringContaining("자영업자 고용보험")})],expect.anything());
    expect(write).not.toHaveBeenCalledWith([expect.objectContaining({eligibility:null})],expect.anything());
  } finally { vi.unstubAllGlobals(); }
});

it("정상 빈 목록과 포털 오류를 구분한다", async () => {
  try {
    vi.stubGlobal("fetch",async()=>new Response("<resultCode>00</resultCode><totalCount>0</totalCount>"));
    expect((await portalPage("https://example.com",1)).xml()).toContain("totalCount");
    vi.stubGlobal("fetch",async()=>new Response('{"response":{"header":{"resultCode":"30"},"body":{"totalCount":0}}}'));
    const invalid = await portalPage("https://example.com",1);
    expect(()=>invalid.json()).toThrow(/기관 오류/);
  } finally { vi.unstubAllGlobals(); }
});

it("지자체는 실패 시각을 기록하고 증분 수집은 마지막 성공 시각을 보존한다", async () => {
  const previous = "2026-01-01T00:00:00.000Z";
  const upsert = vi.fn();
  const log = {select:()=>log,eq:()=>log,maybeSingle:async()=>({data:{last_fetched_at:previous}}),upsert};
  for (const sourceCode of ["gov24","smes","kstartup","local-welfare"]) {
    await runOneCollector({from:()=>log} as never,{
      sourceCode,label:"시험",enabled:()=>true,
      fetch: () => (async function* () { await Promise.reject(new Error("조회 실패")); yield {} as never; })()
    });
    const saved = upsert.mock.lastCall?.[0];
    expect(saved.last_error).toBe("조회 실패");
    expect(saved.last_fetched_at === previous).toBe(sourceCode !== "local-welfare");
  }
});

it("정책자금 점검 때 마지막 성공 자료와 건수를 보존한다", async () => {
  const previous = { last_fetched_at: "2026-12-31T11:47:50.831Z", last_source_id: "426",
    last_published_at: "2026-11-24T00:00:00Z", last_collected_count: 3 };
  const state = { ...previous };
  const save = (row: object) => { Object.assign(state, row); return { error: null }; };
  const log = { select: () => log, eq: () => log, maybeSingle: async () => ({ data: previous }),
    upsert: save, update: (row: object) => ({ eq: () => save(row) }) };
  const result = await runOneCollector({ from: () => log } as never, {
    sourceCode: "semas-policy-fund", label: "시험", enabled: () => true,
    fetch: () => (async function* () { await Promise.reject(new Error("정책자금 공식 점검 안내")); yield {} as never; })(),
  });
  expect(result).toMatchObject({ collected: 0, error: "정책자금 공식 점검 안내" });
  expect(state).toMatchObject({ ...previous, last_error: result.error, updated_at: expect.any(String) });
});

it("정책자금 첫 실패에 성공 시각을 만들지 않고 복구 후 오류를 지운다", async () => {
  const state: Record<string, unknown> = {};
  const log = { select: () => log, eq: () => log,
    maybeSingle: async () => ({ data: Object.keys(state).length ? state : null }),
    upsert: (row: object) => { Object.assign(state, row); return { error: null }; } };
  const db = { from: () => log } as never;
  const source = { sourceCode: "semas-policy-fund", label: "시험", enabled: () => true };
  await runOneCollector(db, { ...source, fetch: async function* () {
    await Promise.reject(new Error("점검 중"));
    yield {} as never;
  } });
  expect(state).toMatchObject({ last_fetched_at: null, last_error: "점검 중" });
  await runOneCollector(db, { ...source, fetch: async function* () { yield* []; } });
  expect(state).toMatchObject({ last_fetched_at: expect.any(String), last_error: null });
});

it("잘못된 응답 구조는 정상 빈 목록으로 보지 않는다", async () => {
  try {
    vi.stubGlobal("fetch",async()=>new Response('{"response":{"body":{"items":{"item":"오류"}}}}'));
    const invalid = await portalPage("https://example.com",1);
    expect(()=>invalid.json()).toThrow(/오류/);
  } finally { vi.unstubAllGlobals(); }
});
