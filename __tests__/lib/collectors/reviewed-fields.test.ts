import { expect, it, vi } from "vitest";
import { runOneCollector, type CollectedItem } from "@/lib/collectors";

type Stored = Record<string, unknown>;

it.each(["fsc", "kinfa"])("%s 금리 표기만 다르면 기존 표시와 새 원자료를 보존한다", async source => {
  const old = "2.0~ 3.5%", rate = "2~3.5%";
  const saved = { interest_rate: old, description: "금리: " + old, loan_amount: "500만원", apply_method: "방문" };
  const next = { interestRate: rate, description: "금리: " + rate, loanAmount: "500만원", applyMethod: "방문", rawPayload: { rate } };
  const changes = [{}, { interestRate: "2~4%" }, { description: "금리: 2~4%" },
    { interestRate: "2~3.51%", description: "금리: 2~3.51%" }, { description: "금리: 2~3.5%\n조건 변경" },
    { loanAmount: "600만원" }, { applyMethod: "온라인" }, { interestRate: "2~3.5% 이내" }];
  const batch = changes.map((change, i) => ({ ...item(source, String(i)), ...next, ...change }));
  const { writes, result } = await collect(batch, batch.map(row => ({ ...saved, source_id: row.sourceId })));
  expect(result).toMatchObject({ collected: 1, skipped: 7, errors: 0 });
  expect(writes[0]).toMatchObject({ ...saved, source_id: "0", raw_payload: next.rawPayload });
});

it("서민금융 재수집에서 검수한 금리와 한도를 지킨다", async () => {
  const {writes,result} = await collect([item("kinfa"),item("kinfa","2"),item("kinfa","3")],
    [{source_id:"1",interest_rate:"검수 금리"},{source_id:"2",loan_amount:"검수 한도"}]);
  expect(writes.map(row=>row.source_id)).toEqual(["3"]);
  expect(result.skipped).toBe(2);
});

function item(sourceCode: string, sourceId = "1"): CollectedItem {
  return { sourceCode, sourceId, table: sourceCode === "bokjiro" ? "welfare" : "loan",
    source: "기관", title: "사업" };
}

// 실제 수집 경로를 거치되 저장은 시험용 목록에서만 확인한다.
async function collect(items: CollectedItem[], stored: Stored[], failure: boolean | string = false, retry: boolean | (() => void) = false) {
  const writes: Stored[] = [];
  const log = { select: () => log, eq: () => log, maybeSingle: async () => ({data:null}), upsert:vi.fn() };
  const table = {
    select: () => table, eq: vi.fn(() => table),
    in: vi.fn(async (key:string, ids:string[]) => failure === true || (ids.length === 1 && ids[0] === failure)
      ? {data:null,error:{message:"비밀값"}} :
      {data:stored.filter(row => ids.includes(String(row[key]))),error:null}),
    upsert: async (rows: Stored[] | Stored) => {
      if (retry && Array.isArray(rows)) {
        if (typeof retry === "function") retry();
        return {error:new Error("묶음 실패")};
      }
      writes.push(...(Array.isArray(rows) ? rows : [rows]));
      return {error:null};
    },
  };
  const db = {from: (name:string) => name === "source_fetch_log" ? log : table};
  const result = await runOneCollector(db as never, {sourceCode:items[0].sourceCode, label:"시험",
    enabled:()=>true, async *fetch(){ yield* items; }});
  return {writes, result, table, report:log.upsert.mock.calls[0]?.[0]};
}

it("묶음 실패 사이 정정된 금리는 재시도에서 보존하고 다른 상품만 저장한다", async () => {
  const log = vi.spyOn(console,"error").mockImplementation(()=>{});
  const stored: Stored[] = [];
  try {
    const {writes,result,report} = await collect([item("fsc"),item("fsc","2")], stored, false, () => {
      stored.push({source_id:"1",interest_rate:"검수한 금리"});
    });
    expect(writes.map(row=>row.source_id)).toEqual(["2"]);
    expect(result).toMatchObject({collected:1,skipped:1,errors:0});
    expect(report.last_error).toContain("보류 1건");
  } finally { log.mockRestore(); }
});

it("재확인이 실패하면 남은 건을 한 번씩만 보류하고 내부 오류는 숨긴다", async () => {
  const log = vi.spyOn(console,"error").mockImplementation(()=>{});
  const stored: Stored[] = [];
  try {
    const {writes,result} = await collect([item("fsc"),item("fsc","2"),item("fsc","3")], stored, "2", true);
    expect(writes.map(row=>row.source_id)).toEqual(["1"]);
    expect(result).toMatchObject({collected:1,skipped:2,error:"재시도 전 기존 자료 조회 실패"});
  } finally { log.mockRestore(); }
});

function notice(number: string) {
  const sourceId = "View.do?cbIdx=310&bcIdx=" + number;
  return {...item("mss", sourceId), sourceUrl:"https://www.mss.go.kr/site/smba/ex/bbs/" + sourceId};
}

it("번호 없는 중기부 기존 공고의 주소가 일치하면 중복 등록하지 않고 다른 회차는 저장한다", async () => {
  const old = notice("1063907"), next = notice("1063908");
  const {writes,result} = await collect([old,next], [{source_id:null,source_url:old.sourceUrl}]);
  expect(writes.map(row=>row.source_id)).toEqual([next.sourceId]);
  expect(result).toMatchObject({collected:1,skipped:1});
});

it("이미 연결된 옛 공고는 같은 번호의 대표 공고 갱신을 막지 않는다", async () => {
  const main = notice("1063907");
  const {writes} = await collect([main], [
    {source_id:null,source_url:main.sourceUrl},
    {source_id:main.sourceId,source_url:main.sourceUrl},
  ]);
  expect(writes).toHaveLength(1);
});

it("기관 첫 화면만 같은 공고는 다른 사업으로 유지한다", async () => {
  const sourceUrl = "https://www.mss.go.kr/";
  const {writes,table} = await collect([{...item("mss"),sourceUrl}], [{source_id:null,source_url:sourceUrl}]);
  expect(writes).toHaveLength(1);
  expect(table.in).toHaveBeenCalledTimes(1);
});

it("공식 주소 대조가 실패한 묶음은 저장하지 않는다", async () => {
  const stored: Stored[] = [];
  vi.spyOn(stored,"filter").mockReturnValueOnce([]).mockImplementation(() => { throw new Error("비밀값"); });
  const {writes,result} = await collect([notice("1063907")], stored);
  expect(writes).toHaveLength(0);
  expect(result.skipped).toBe(1);
  expect(result.error).toBe("기존 자료 조회 실패 또는 검수 오류");
});

it("묶음 실패 중 같은 공식 주소가 추가되면 개별 재시도도 보류한다", async () => {
  const log = vi.spyOn(console,"error").mockImplementation(()=>{});
  const stored: Stored[] = [], old = notice("1063907");
  try {
    const {writes,result} = await collect([old], stored, false, () => {
      stored.push({source_id:null,source_url:old.sourceUrl});
    });
    expect(writes).toHaveLength(0);
    expect(result.skipped).toBe(1);
  } finally { log.mockRestore(); }
});

it("허그일자리 검수 내용과 기관 주소를 보존하고 새 사업은 저장한다", async () => {
  const old = {source_id:"1", target:"추천 대상", eligibility:"만 18세 이상", apply_method:"방문",
    source_url:"https://www.koreha.or.kr/detail"};
  const {writes,result,report,table} = await collect([
    {...item("bokjiro"), target:"", sourceUrl:"https://www.bokjiro.go.kr/list"},
    item("bokjiro","2")], [old]);
  expect(writes.map(x=>x.source_id)).toEqual(["2"]);
  expect(table.eq).toHaveBeenCalledWith("source_code","bokjiro");
  expect(result).toMatchObject({collected:1,skipped:1,errors:0});
  expect(report.last_error).toContain("보류 1건");
});

it.each([
  ["fsc","interest_rate","3.0~4.0% (고정금리)",{interestRate:"3~4%"}],
  ["fsc","title","세종 소상공인 운영자금 최대 7,000만원 보증대출",{title:"세종 소상공인 자금"}],
  ["fsc","loan_amount","7000만원",{loanAmount:"-"}],
  ["mss","target","중소기업",{target:"지원 자격은 해당 공고에서 확인하세요."}],
  ["mss","apply_end","2026-12-31",{}],
  ["bokjiro","apply_url","https://example.org/1",{applyUrl:"잘못된 주소"}],
  ["bokjiro","description","검수한 원문 설명",{description:"짧은 안내"}],
  ["bokjiro","benefits","현금지급",{benefits:"프로그램/서비스"}],
] as const)("기존 %s의 %s 손실을 막는다", async (source, key, value, change) => {
  const {writes,result} = await collect([{...item(source),...change}], [{source_id:"1",[key]:value}]);
  expect(writes).toHaveLength(0);
  expect(result.skipped).toBe(1);
});

it("중기부의 잘못된 부서명은 교정하고 원래 저장 대상에서 빠진 상세값은 건드리지 않는다", async () => {
  const {writes} = await collect([{...item("mss"),rawPayload:{writerPosition:"기업과"},
    target:"지원 자격은 해당 공고에서 확인하세요."}], [{source_id:"1",target:"기업과",loan_amount:"300만원"}]);
  expect(writes).toHaveLength(1);
  expect(writes[0]).not.toHaveProperty("loan_amount");
});

it("중기부 부서명과 실제 지원 대상이 다르면 안내 문구로 덮지 않는다", async () => {
  const {writes} = await collect([{...item("mss"),rawPayload:{writerPosition:"기업과"},
    target:"지원 자격은 해당 공고에서 확인하세요."}], [{source_id:"1",target:"도내 중소기업"}]);
  expect(writes).toHaveLength(0);
});

it("기존 자료가 없는 같은 번호의 다른 내용은 개별 저장으로 덮어쓰지 않는다", async () => {
  const {writes,result} = await collect([item("fsc"),{...item("fsc"),title:"다른 상품"},item("fsc","2")], []);
  expect(writes.map(row=>row.source_id)).toEqual(["2"]);
  expect(result.skipped).toBe(2);
});

it("수집처와 다른 표가 섞이면 조회한 표 밖으로 저장하지 않는다", async () => {
  const {writes,result} = await collect([{...item("bokjiro"),table:"loan"}], []);
  expect(writes).toEqual([]);
  expect(result.skipped).toBe(1);
});

it("여러 묶음에서 기존 상품의 보호가 유지된다", async () => {
  const items = Array.from({length:201}, (_, i)=>item("fsc",String(i)));
  const {writes,result} = await collect(items,[{source_id:"200",interest_rate:"고정금리"}]);
  expect(result).toMatchObject({collected:200,skipped:1});
  expect(writes.some(row=>row.source_id==="200")).toBe(false);
});

it("기존 자료 조회가 실패하면 개별 재시도로 우회하지 않는다", async () => {
  const {writes,result} = await collect([item("fsc")], [], true);
  expect(writes).toEqual([]);
  expect(result.error).toMatch(/기존 자료 조회 실패/);
  expect(result.error).not.toContain("비밀값");
  expect(result.skipped).toBe(1);
});

it("같은 제목의 다른 번호는 유지하고 저장 실패 시에도 보류 자료는 재시도하지 않는다", async () => {
  const log = vi.spyOn(console,"error").mockImplementation(()=>{});
  try {
    const {writes} = await collect([item("fsc"),item("fsc","2")], [{source_id:"1",interest_rate:"고정금리"}], false,true);
    expect(writes.map(x=>x.source_id)).toEqual(["2"]);
  } finally { log.mockRestore(); }
});
