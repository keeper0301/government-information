import { afterEach, expect, it, vi } from "vitest";
import employment from "@/lib/collectors/employment";
import bizinfo from "@/lib/collectors/bizinfo";
import smes from "@/lib/collectors/smes";
import { applicationCloseTime } from "@/lib/policy/application-deadline";
import kinfa from "@/lib/collectors/kinfa";
import { financeDuplicates, noticeGuard } from "@/lib/collectors/notice-guard";
import { runOneCollector, type CollectedItem } from "@/lib/collectors";
import { reviewedFields } from "@/lib/collectors/reviewed-fields";
it("타 기관의 같은 번호·상품·제공처만 보류한다", async () => {
  const table = { select:()=>table, eq:()=>table, in:async()=>({data:[
    {source_id:"1",title:"대출 (은행)",source:"은행"},
    {source_id:"2",title:"대출 (다른은행)",source:"다른은행"},
    {source_id:"3",title:"다른 상품 (은행)",source:"은행"},
  ]}) };
  const items = ["1","2","3","4"].map(sourceId=>({...row,sourceId,table:"loan" as const,
    sourceCode:"kinfa",title:"대출",source:"은행"}));
  const held = await financeDuplicates({from:()=>table} as never,"kinfa",items);
  expect([...held]).toEqual(["1"]);
});
it.each(["kinfa","fsc"])("편집된 제목도 기관·상품번호·원제목이 일치할 때만 중복 보류한다 %s",async sourceCode=>{
  const source = "세종신용보증재단";
  const original_title = "세종특별자치시 소상공인 자금";
  const saved = {source_id:"191",source,original_title,title:"세종 소상공인 운영자금 최대 7,000만원 보증대출"};
  const candidate = {...row,table:"loan" as const,sourceCode,source,sourceId:"191",
    title:sourceCode==="kinfa" ? original_title : original_title+" ("+source+")"};
  for (const [change,expected] of [[{},true],[{source:"다른 기관"},false],[{source_id:"190"},false],
    [{original_title:"다른 자금"},false],[{original_title:null},false],[{original_title:{}},false]] as const) {
    const table = {select:()=>table,eq:()=>table,in:async()=>({data:[{...saved,...change}]})};
    const held = await financeDuplicates({from:()=>table} as never,sourceCode,[candidate]);
    expect(held.has("191")).toBe(expected);
  }
});
it("금융위에서 먼저 조회해도 서민금융 상품을 새로 만들지 않는다", async () => {
  const table = {select:()=>table,eq:()=>table,in:async()=>({data:[{source_id:"7",source:"은행",title:"상품"}]})};
  const item = {...row,table:"loan" as const,sourceCode:"fsc",source:"은행",title:"상품 (은행)"};
  const db = {from:()=>({select:()=>({eq:(_:string,s:string)=>s==="kinfa"?table:{in:async()=>({data:[]})}})})};
  const guard = reviewedFields(db as never,"fsc",()=>({}))!;
  expect(await guard.review([item])).toEqual([]);
  expect(guard.report()).toBe("기관 간 중복 1건");
});
afterEach(() => { vi.unstubAllGlobals(); });
const opts = { lastFetchedAt: null };
const row: CollectedItem = {sourceCode:"kstartup", sourceId:"7", table:"welfare",
  title:"같은 공고", source:"센터", region:"서울", applyEnd:"2027-12-01"};

it("기업마당 인력만 기존 기업마당 번호로 보완한다", async () => {
  vi.stubGlobal("fetch", async () => Response.json({jsonArray:[
    {pblancId:"1",pblancNm:"다른 공고",lcategory:"수출"},
    {pblancId:"2",pblancNm:"일자리",pldirSportRealmLclasCodeNm:"인력"}
  ]}));
  expect((await employment.fetch(opts).next()).value).toMatchObject({sourceCode:"bizinfo",sourceId:"2"});
});

it("전북 설명회는 원문과 일치할 때만 행사일과 별개로 접수 마감 시각을 보완한다", async () => {
  const event = {eventInfoId:"EVEN_000000000070007",nttNm:"[전북] 2027년 중소기업 수출지원시책 설명회",
    bizinfoUrl:"/web/lay1/bbs/S1T122C127/AX/210/view.do?eventInfoId=EVEN_000000000070007",
    eventBeginEndDe:"20270112 ~ 20270112",rceptPd:"2026-12-24 ~ 2027-01-07",registDe:"20261224"};
  const other = {...event,eventInfoId:"EVEN_123",bizinfoUrl:event.bizinfoUrl.replace(event.eventInfoId,"EVEN_123")};
  vi.stubGlobal("fetch", async () => Response.json({jsonArray:[event,other,{...event,nttNm:"다른 행사"},
    {...event,rceptPd:"2026-12-24 ~ 2027-01-08"},{...event,eventBeginEndDe:"20270113 ~ 20270113"},
    {...event,bizinfoUrl:"/other?eventInfoId="+event.eventInfoId}]}));
  const items = [];
  for await (const item of smes.fetch(opts)) items.push(item);
  expect(items.map(item => applicationCloseTime(item.applyEnd ?? null,item.applyMethod ?? null)))
    .toEqual([Date.parse("2027-01-07T17:00:00+09:00"),null,null,null,null,null]);
});
it("행사 기간은 신청 기간으로 쓰지 않고 상대 주소를 복원한다", async () => {
  vi.stubGlobal("fetch", async () => Response.json({jsonArray:[{
    eventInfoId:"EVEN_123",nttNm:"실무교육",eventBeginEndDe:"20270202 ~ 20270203",
    bizinfoUrl:"/view.do?eventInfoId=EVEN_123",areaNm:"서울",originEngnNm:"센터",
    nttCn:"설명",rceptPd:"~ 2027-01-01",registDe:"20261210"
  }]}));
  expect((await smes.fetch(opts).next()).value).toMatchObject({sourceId:"EVEN_123",applyStart:null,
    applyEnd:"2027-01-01",sourceUrl:"https://www.bizinfo.go.kr/view.do?eventInfoId=EVEN_123"});
});

it("서민금융 조회 중 실패하면 앞쪽 일부 상품도 보내지 않는다", async () => {
  const xml="<totalCount>101</totalCount>" + Array.from({length:100},(_,i)=>
    `<item><seq>${i}</seq><finprdnm>시험</finprdnm></item>`).join("");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce(new Response(xml)).mockResolvedValueOnce(new Response("",{status:429})));
  await expect(kinfa.fetch(opts).next()).rejects.toThrow(/429/);
});

it("서민금융 30초 응답은 재요청 없이 받고 전체 대기는 75초 이내다", async () => {
  vi.useFakeTimers();
  try {
    const get = vi.fn((_url, {signal}) => new Promise<Response>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("시간 초과")));
      setTimeout(() => resolve(new Response("<totalCount>0</totalCount>")), 30000);
    }));
    vi.stubGlobal("fetch", get);
    const pending = kinfa.fetch(opts).next().catch(() => null);
    await vi.advanceTimersByTimeAsync(75000);
    expect(get).toHaveBeenCalledTimes(1);
    expect((await pending)?.done).toBe(true);
  } finally { vi.useRealTimers(); }
});

it("서민금융은 여러 쪽을 읽어도 75초가 지나면 일부 상품을 저장하지 않는다", async () => {
  vi.useFakeTimers();
  try {
    const get = vi.fn((_url, {signal}) => new Promise<Response>((resolve, reject) => {
      const page = get.mock.calls.length;
      signal.addEventListener("abort", () => reject(new Error("시간 초과")));
      const rows = Array.from({length:100}, (_,i) =>
        `<item><seq>${page*100+i}</seq><finprdnm>시험</finprdnm></item>`).join("");
      setTimeout(() => resolve(new Response("<totalCount>300</totalCount>" + rows)), 30000);
    }));
    vi.stubGlobal("fetch", get);
    const failed = expect(kinfa.fetch(opts).next()).rejects.toThrow(/3쪽/);
    await vi.advanceTimersByTimeAsync(75000);
    await failed;
    expect(get).toHaveBeenCalledTimes(3);
  } finally { vi.useRealTimers(); }
});

it("서민금융 포털이 제공기관 시간 초과 코드 05를 확정하면 같은 요청을 반복하지 않는다", async () => {
  const get = vi.fn(async () => new Response("<returnReasonCode>05</returnReasonCode>",{status:504}));
  vi.stubGlobal("fetch",get);
  await expect(kinfa.fetch(opts).next()).rejects.toThrow(/504.*포털 코드 05/);
  expect(get).toHaveBeenCalledTimes(1);
});

it("서민금융 제공기관 시간 초과 뒤 한 번만 재조회한다", async () => {
  const get=vi.fn().mockResolvedValueOnce(new Response("",{status:504}))
    .mockResolvedValueOnce(new Response("<totalCount>0</totalCount>"));
  vi.stubGlobal("fetch",get);
  expect((await kinfa.fetch(opts).next()).done).toBe(true);
  expect(get).toHaveBeenCalledTimes(2);
});

it("다른 출처의 동일 공고와 배치 내 중복은 건너뛰고 다른 회차는 보존한다", async () => {
  const upsert=vi.fn(async()=>({error:null}));
  const log={select:()=>log,eq:()=>log,maybeSingle:async()=>({data:null}),upsert:vi.fn()};
  const saved={source_code:"bizinfo",source_id:"3",title:row.title,region:"서울",source:"센터",apply_end:row.applyEnd};
  const table={upsert,select:()=>table,in:async()=>({data:[saved],error:null})};
  const next={...row,sourceId:"8",applyEnd:"2027-12-20"};
  const result=await runOneCollector({from:(n:string)=>n==="source_fetch_log"?log:table} as never,
    {sourceCode:"kstartup",enabled:()=>true,label:"창업",async *fetch(){yield row;yield next;yield next;}});
  expect(result).toMatchObject({collected:1,skipped:2,errors:0});
  expect(upsert.mock.calls[0]).toEqual([[expect.objectContaining({source_id:"8"})],expect.anything()]);
});

it.each([
  ["[비수도권] 교육", "부산,대구,전남광주,교육", "부산,대구,전남광주통합특별시"],
  ["[비수도권] 교육", "인천,대구,교육", "인천,대구"],
  ["[전국] 수도권 설명회", "서울,교육", "전국"],
  ["[비수도권] 교육", "교육", "지역 확인 필요"],
])("행사 대상은 제목과 명시된 지역을 함께 확인한다 %s %s", async (nttNm, hashtags, region) => {
  vi.stubEnv("BIZINFO_API_KEY", "시험");
  vi.stubGlobal("fetch", async () => Response.json({jsonArray:[{
    eventInfoId:"EVEN_123", nttNm, hashtags, areaNm:"전국", bizinfoUrl:"/view.do?eventInfoId=EVEN_123",
  }]}));
  expect((await smes.fetch(opts).next()).value).toMatchObject({region});
});

it("기업마당 신규 수집 시 접수 방법과 원문을 함께 보존한다", async () => {
  const original = {pblancId:"PBLN_123", pblancNm:"안심식당 공고", reqstMthPapersCn:"방문, 이메일, 팩스 접수<br>팩스 후 전화"};
  vi.stubGlobal("fetch", async () => Response.json({jsonArray:[original]}));
  expect((await bizinfo.fetch(opts).next()).value).toMatchObject({
    sourceId:original.pblancId, applyMethod:"방문, 이메일, 팩스 접수\n팩스 후 전화", rawPayload:original,
  });
});

const sbiz = { ...row, sourceCode:"sbiz24", source:"소상공인시장진흥공단", region: "전국" };
function guardFor(saved: Record<string, unknown>[], error = false) {
  const db = { from: (store: string) => {
    const query = { select:()=>query, eq:()=>query, in:async (field:string, values:string[])=>({
      error, data:saved.filter(r=>r.store===store && values.includes(String(r[field]))) }) };
    return query;
  }};
  return noticeGuard(db as never,"sbiz24")!;
}

it("소상공인24는 제목이 바뀐 기존 번호를 덮지 않고 새 번호만 한 번 전달한다", async () => {
  const guard = guardFor([{store:"welfare_programs",source_code:"sbiz24",source_id:"7",title:"검수 완료"}]);
  const fresh = {...sbiz,sourceId:"8"};
  expect(await guard([sbiz,fresh,fresh])).toEqual([fresh]);
});

it("타 기관의 연도별 통합공고와 융자계획은 대출 자료까지 대조한다", async () => {
  const title = "2026년 중소기업 수출지원사업 통합공고";
  const guard = guardFor([{store:"loan_programs",source_code:"mss",title},
    {store:"loan_programs",source_code:"semas-policy-fund",title:"2026년도 소상공인 정책자금 융자계획 공고(수정)"}]);
  const next = {...sbiz,sourceId:"9",title:title.replace("2026","2027")};
  expect(await guard([{...sbiz,title},{...sbiz,sourceId:"8",title:"2026년 소상공인 정책자금 융자계획 공고(수정)"},next])).toEqual([next]);
});

it("립스 표기 차이는 같은 기관과 마감일에서만 보류한다", async () => {
  const title = "「2026년 소상공인 투자연계 지원사업」 립스(LIPS) 프로그램 소상공인 모집 공고";
  const guard = guardFor([{store:"welfare_programs",source_code:"kstartup",source:sbiz.source,
    title:"2026년 소상공인 투자연계 지원사업 립스 프로그램 참여 소상공인 모집 공고",apply_end:sbiz.applyEnd,region:"전국"}]);
  const next = {...sbiz,title,sourceId:"9",applyEnd:"2027-12-02"};
  expect(await guard([{...sbiz,title},next])).toEqual([next]);
});

it("기존 자료 조회 실패 시 소상공인24 저장을 중단한다",async()=>{
  await expect(guardFor([],true)([sbiz])).rejects.toThrow(/중복/);
});
