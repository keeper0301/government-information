import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/app-policy-updates/change/route";
const result = vi.fn(), select = vi.fn(), visibility = vi.fn(), lookup = vi.fn();
// 앞선 시험의 조회 기록과 미사용 응답이 다음 시험에 섞이지 않게 합니다.
beforeEach(() => {
  for (const mock of [result, select, visibility, lookup]) mock.mockReset();
});
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => ({
  from: () => ({
    select(fields: string) { select(fields); return this; },
    eq(...args: unknown[]) {lookup(...args); return this;},
    not(...args: unknown[]) {visibility(...args); return this;}, is() {return this;}, maybeSingle: result,
  }),
}) }));
const request = (kind = "welfare", id = "12345678-1234-1234-1234-123456789abc") =>
  GET(new Request("https://www.keepioo.com/api/app-policy-updates/change?path=/" + kind + "/" + id));
it("허용되지 않은 주소와 공개되지 않은 자료는 반환하지 않는다", async () => {
  expect((await request("admin")).status).toBe(400);
  expect(result).not.toHaveBeenCalled();
  result.mockResolvedValueOnce({data:null}).mockResolvedValueOnce({error:true});
  expect((await request()).status).toBe(404);
  expect((await request()).status).toBe(503);
});
it("공백은 무시하고 금액과 일정 및 조건을 따로 비교한다", async () => {
  result.mockResolvedValueOnce({data:{target:"서울 주민", benefits:"첫 금액"}})
    .mockResolvedValueOnce({data:{target:"서울  주민", benefits:"변경 금액"}})
    .mockResolvedValueOnce({data:{target:"다른 대상", apply_end:"2027-01-01", benefits:"변경 금액"}});
  const [a,b,c] = await Promise.all([request(),request(),request()].map(async res=>(await res).json()));
  expect(a.conditions).toBe(b.conditions);
  expect(a.amount).not.toBe(b.amount);
  expect(b.amount).toBe(c.amount);
  expect(b.schedule).not.toBe(c.schedule);
  expect(b.conditions).not.toBe(c.conditions);
  expect(JSON.stringify(a)).not.toContain("서울");
});
it("시작일만 변경되면 마감일은 유지하고 미정인 날짜는 비워 둔다", async () => {
  for (const apply_start of ["2026-07-01", "2026-07-02"]) {
    result.mockResolvedValueOnce({data:{apply_start,apply_end:"2026-12-18"}});
    expect((await (await request("loan")).json()).deadline).toBe("2026-12-18");
  }
  result.mockResolvedValueOnce({data:{apply_end:null}});
  expect((await (await request()).json()).deadline).toBeNull();
});
it("대출은 금리와 한도를 조회하고 복지 전용 열을 제외한다", async () => {
  result.mockResolvedValueOnce({data:{interest_rate:"금리"}});
  expect((await request("loan")).status).toBe(200);
  expect(select.mock.lastCall?.[0]).toContain("loan_amount,interest_rate");
  expect(select.mock.lastCall?.[0]).not.toContain("selection_criteria");
  expect(select.mock.lastCall?.[0]).not.toContain("raw_payload");
});
const mssNumber = "View.do?cbIdx=310&bcIdx=1064384";
const mssLink = "https://www.mss.go.kr/site/smba/ex/bbs/" + mssNumber;
const previousLoan = { source_code:"mss", source_id:null, source_url:mssLink,
  duplicate_of_id:"92c20e9b-025b-4fb7-8f52-6864c44fa7f8", apply_end:null };
const currentLoan = { source_code:"mss", source_id:mssNumber, source_url:mssLink,
  apply_end:"2026-12-31", loan_amount:"검수한 한도", target:"검수한 대상" };
it("번호가 비어 있는 중기부 옛 주소는 같은 공식 공고의 최신 변경 정보만 받는다", async () => {
  result.mockResolvedValueOnce({data:previousLoan}).mockResolvedValueOnce({data:currentLoan});
  const response = await request("loan");
  expect(response.status).toBe(200);
  expect(lookup).toHaveBeenLastCalledWith("id", previousLoan.duplicate_of_id);
  expect(visibility.mock.calls).toEqual([["is_hidden","is",true],["is_hidden","is",true]]);
  for (const field of ["source_id","source_code","source_url"])
    expect(select.mock.lastCall?.[0].split(",")).toContain(field);
  const alias = await response.json();
  expect(alias.deadline).toBe(currentLoan.apply_end);
  expect(Object.keys(alias).sort()).toEqual(["amount","conditions","deadline","schedule"]);
  result.mockResolvedValueOnce({data:currentLoan});
  expect(alias).toEqual(await (await request("loan")).json());
});
const fakeLink = mssLink.replace("www.mss.go.kr","example.org");
it.each([
  ["2f79e6c9-9b80-4777-a705-821404fc6b6c","bizinfo","PBLN_000000000121832","9ea7f695-b264-44d3-826f-3e613be3b690"],
  ["3a0d6352-c64c-4e73-a8d9-42e3963b4ae6","press_l2_confirm","7b7c974e-3252-43ff-8b91-b4256e88f810","0ca3cdde-7eaf-497f-baa0-779e5f7b6a9f"]
])("과거 공고는 원래 조건을 비교하고 다른 번호는 거절한다 %s",async(id,source_code,source_id,duplicate_of_id)=>{
  const data = {source_code,source_id,duplicate_of_id,apply_end:"2026-12-31"};
  result.mockResolvedValueOnce({data});
  expect((await (await request("loan",id)).json()).deadline).toBe(data.apply_end);
  result.mockResolvedValueOnce({data:{...data,source_id:"다른 번호"}});
  expect((await request("loan",id)).status).toBe(404);
});
const finance = {source_code:"kinfa",source_id:"280",source:"기관",title:"대출",
  duplicate_of_id:previousLoan.duplicate_of_id,apply_end:null,interest_rate:"기존 표시"};
const representative = {...finance,source_code:"fsc",title:"대출 (기관)",duplicate_of_id:null,interest_rate:"대표 표시"};
it("이전 주소에서 최대 표기만 무시하고 실제 금액과 금리 변경은 감지한다",async()=>{
  const old = {...finance,loan_amount:"최대 5000만원"};
  result.mockResolvedValueOnce({data:{...old,duplicate_of_id:null}});
  const before = (await (await request("loan")).json()).amount;
  for (const [loan_amount,interest_rate,same] of [["5000만원","기존 표시",true],["6000만원","기존 표시",false],["5000만원","새 금리",false]] as const) {
    result.mockResolvedValueOnce({data:old}).mockResolvedValueOnce({data:{...representative,loan_amount,interest_rate}});
    expect((await (await request("loan")).json()).amount===before).toBe(same);
  }
});
it.each([
  ["30","99e91f0e-d402-4f64-981a-6ae4e3162eca","0ca3cdde-7eaf-497f-baa0-779e5f7b6a9f"],
  ["210","2ce15e43-ab55-49df-a733-745977cb629e","9ea7f695-b264-44d3-826f-3e613be3b690"]
])("기존 공고가 연결된 %s번은 검증된 두 주소에서만 반대로 연결한다",async (source_id,id,duplicate_of_id)=>{
  for (const [path,source,status] of [[id,"기관",200],[id.toUpperCase(),"기관",200],[id,"다른기관",404],[duplicate_of_id,"기관",404]] as const) {
    result.mockReset().mockResolvedValueOnce({data:{...representative,source_id,duplicate_of_id}})
      .mockResolvedValueOnce({data:{...finance,source_id,source,duplicate_of_id:null}});
    try { expect((await request("loan",path)).status).toBe(status); } finally { result.mockReset(); }
  }
});
it("금융상품 이전 주소는 공개 대표본의 번호·제공기관·상품명이 모두 같아야 연결한다", async () => {
  result.mockResolvedValueOnce({data:finance}).mockResolvedValueOnce({data:representative});
  const response = await request("loan");
  expect(response.status).toBe(200);
  result.mockResolvedValueOnce({data:representative});
  expect(await response.json()).toEqual(await (await request("loan")).json());
});
it.each([{source_id:"281"},{source:"다른기관"},{title:"별개 대출"},{source_code:"kinfa"},
  {duplicate_of_id:"다른 연결"},{source_url:"https://example.org"}])("잘못된 금융상품 연결 거부 %j",async change=>{
  result.mockReset().mockResolvedValueOnce({data:finance}).mockResolvedValueOnce({data:{...representative,...change}});
  try {expect((await request("loan")).status).toBe(404);} finally {result.mockReset();}
});
it.each([
  [{source_code:"kinfa"}, {source_code:"kinfa"}], [{}, {source_code:"fsc"}], [{source_id:mssNumber+"1"}, {}],
  [{source_url:mssLink+"1"}, {}], [{}, {source_url:mssLink+"1"}], [{}, {source_id:mssNumber+"1"}],
  [{}, {source_id:null}], [{source_url:fakeLink}, {source_url:fakeLink}], [{source_url:null}, {source_url:null}],
  [{}, {duplicate_of_id:"다른 주소"}], [{}, null],
] as const)("기관·원문·번호가 불확실하거나 대표 공고가 없으면 중단한다 %j %j", async (old, main) => {
  result.mockReset().mockResolvedValueOnce({data:{...previousLoan,...old}})
    .mockResolvedValueOnce({data:main && {...currentLoan,...main}});
  try { expect((await request("loan")).status).toBe(404); } finally { result.mockReset(); }
});
it("중기부 대표 공고 조회 오류를 공고 삭제로 판단하지 않는다", async () => {
  result.mockResolvedValueOnce({data:previousLoan}).mockResolvedValueOnce({error:true});
  try { expect((await request("loan")).status).toBe(503); } finally { result.mockReset(); }
});
const legacy = { source_code: "bizinfo", apply_start: null, apply_end: null,
  primary_period: null, period: "2026-12-10 ~ 2026-12-16" };
it("기업마당 원자료의 마감 연장을 감지하고 같은 기간이 정식 날짜로 옮겨져도 중복 안내하지 않는다", async () => {
  result.mockResolvedValueOnce({ data: legacy })
    .mockResolvedValueOnce({ data: { ...legacy, period: "2026-12-10 ~ 2026-12-18" } })
    .mockResolvedValueOnce({ data: { ...legacy, apply_start: "2026-12-10", apply_end: "2026-12-18" } });
  const initial = await (await request()).json();
  const extended = await (await request()).json();
  const normalized = await (await request()).json();
  expect(initial.deadline).toBe("2026-12-16");
  expect(extended.deadline).toBe("2026-12-18");
  expect(initial.schedule).not.toBe(extended.schedule);
  expect(extended).toEqual(normalized);
  expect(select.mock.lastCall?.[0]).toContain("period:raw_payload->>reqstBeginEndDe");
});
it.each([{ primary_period: "예산 소진 시까지" }, { source_code: "other" },
  { apply_start: "2026-12-11" }, { period: "2026-12-10 ~ 2026-12-32" },
  { period: "2026-12-18 ~ 2026-12-10" }])("불확실한 원자료를 마감일로 쓰지 않는다 %j", async change => {
  result.mockResolvedValueOnce({ data: { ...legacy, ...change } });
  expect((await (await request()).json()).deadline).toBeNull();
});
it("공개된 같은 사업의 옛 주소로도 대표 정책 마감을 확인한다", async () => {
  result.mockResolvedValueOnce({data:{source_code:"local-welfare", source_id:"WLF00005512",
    duplicate_of_id:"12345678-1234-1234-1234-123456789abd"}})
    .mockResolvedValueOnce({data:{source_code:"local-welfare",serv_id:"WLF00005512",apply_end:"2027-03-01"}});
  expect((await (await request()).json()).deadline).toBe("2027-03-01");
});
it.each([null, { serv_id: "WLF00000000" }, { serv_id: "WLF00005512", duplicate_of_id: "다른주소" }])(
  "사라졌거나 다른 사업이거나 재연결된 대표본은 사용하지 않는다", async main => {
    result.mockResolvedValueOnce({ data: { source_code: "local-welfare", source_id: "WLF00005512",
      duplicate_of_id: "12345678-1234-1234-1234-123456789abd" } })
      .mockResolvedValueOnce({ data: main && { source_code: "local-welfare", ...main } });
    expect((await request()).status).toBe(404);
  });
it("사업번호가 변경된 검증 쌍은 같은 공식 원문과 대표 연결이 모두 필요하다", async () => {
  const source_url = "https://www.bokjiro.go.kr/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do?wlfareInfoId=WLF00006683&wlfareInfoReldBztpCd=02";
  const alias = {source_code:"local-welfare",source_id:"WLF00006147",source_url,
    duplicate_of_id:"f7cb4fb4-3afe-4c28-a9a7-7c67bf209c8c"};
  const main = {source_code:"local-welfare",serv_id:"WLF00004920",source_url};
  for (const [change, status] of [[{},200], [{source_url:source_url+"1"},404], [{serv_id:"WLF00000001"},404],
    [{duplicate_of_id:"다른 글"},404]] as const) {
    result.mockResolvedValueOnce({data:alias}).mockResolvedValueOnce({data:{...main,...change}});
    expect((await request()).status).toBe(status);
  }
});
it.each([
  ["d54ff922-f26b-44e1-bd61-36b5337d0d74","PBLN_000000000122526"],
  ["28fb5584-4ae7-4a95-8d68-5550588c10e3","PBLN_000000000123797"],
  ["3c84ed08-34b1-4883-9735-f11722f74c83","PBLN_000000000123983"],
])("조기 종료는 같은 주소의 다른 사업과 구분한다 %s", async (id, code) => {
  async function read(source_id: string) {
    result.mockResolvedValueOnce({data:{ source_code:"bizinfo", source_id, apply_end:"2026-12-31" }});
    return (await request("welfare",id)).json();
  }
  const old = await read(code);
  expect(old).toMatchObject({ closed: true, deadline: null });
  const current = await read("PBLN_000000000126438");
  expect(current.deadline).toBe("2026-12-31");
  expect(current.schedule).not.toBe(old.schedule);
});
it.each([
  ["305","최대 운영자금 최대 2000, 창업자금 5000만원","운영자금 최대 2000만원, 창업자금 5000만원","기준금리 + 2.5%","기준금리 + 2.5%"],
  ["318","최대 학자금 1000, 그 외 1500만원","학자금 1000만원, 그 외 1500만원","학자금 2, 그 외 4%","학자금 2%, 그 외 4%"],
  ["264","100000만원","100000만원","4.18~% (변동금리)","4.18% 이상 (변동금리)","fsc"],
  ["198","1500만원","1500만원","2~4% (고정금리)","2~4%","fsc","은행동행론 (신용회복위원회)"]
])("금융상품 %s 표기 변경만 알림에서 제외",async(source_id,old,limit,rate,next,source_code="kinfa",title="")=>{
  const cases = [[old,rate,title],[limit,next,title],["1700만원",next,title],[limit,"2~5%",title]];
  if (title) cases.push([limit,next,"다른 상품"]);
  const [before, corrected, ...changes] = await Promise.all(cases.map(async ([loan_amount,interest_rate,name])=>{
    result.mockResolvedValueOnce({data:{source_code,source_id,loan_amount,interest_rate,title:name}});
    return (await (await request("loan")).json()).amount;
  }));
  expect([corrected === before, changes.includes(before)]).toEqual([true, false]);
});

it.each([
  ["330","청년 미래이음 대출","youngFutureLinkLoan","최대 500만원","4.5% (4.5)"],
  ["331","금융취약계층 생계자금","financialGroupAid","최대 500만원","4.5%"],
  ["332","미소금융 운영자금_청년","smileFinanceFunds","최대 3000만원","4.5% (4.5)"],
  ["333","미소금융 운영자금_프리랜서","smileFinanceFunds","최대 1000만원","4.5%"],
])("미소금융 %s의 금리 상한 표기 교정만 기존 알림으로 비교한다",async (source_id,title,page,loan_amount,old)=>{
  const source_url = "https://www.kinfa.or.kr/financialProduct/" + page + ".do";
  const row = {source_id,title,source_url,loan_amount,source_code:"kinfa",source:"서민금융진흥원",interest_rate:"연 4.5% 이내"};
  async function read(change: Partial<typeof row>) {
    result.mockResolvedValueOnce({data:{...row,...change}});
    const response = await request("loan");
    expect(response.status).toBe(200);
    return (await response.json()).amount;
  }
  const before = await read({interest_rate:old});
  expect(await read({})).toBe(before);
  for (const change of [{source_id:"999"},{source_code:"fsc"},{title:"다른 상품"},{source:"다른 기관"},
    {source_url:source_url+"1"},{interest_rate:"연 4.6% 이내"},{loan_amount:"최대 5100만원"}])
    expect(await read(change)).not.toBe(before);
});
it.each([
  ["270","kinfa","혁신성장촉진자금","소상공인시장진흥공단",
    "https://mss.go.kr/site/smba/ex/bbs/View.do?bcIdx=1072683&cbIdx=310","3.91% (변동금리)","정책자금 기준금리 + 0.4%p (변동금리)"],
  ["270","fsc","혁신성장촉진자금 (소상공인시장진흥공단)","소상공인시장진흥공단",
    "https://mss.go.kr/site/smba/ex/bbs/View.do?bcIdx=1072683&cbIdx=310","3.91% (변동금리)","정책자금 기준금리 + 0.4%p (변동금리)"],
  ["303","kinfa","창원시 희망더드림 특별자금","경남신용보증재단",
    "https://www.bizinfo.go.kr/see/seeh/selectSmesPblancView.do?pblancId=PBLN_000000000110103","2.5%","취급 금융기관에 확인 (2025년 공고 기준 1년간 연 2.5% 이자 지원)"],
  ["303","fsc","창원시 희망더드림 특별자금 (경남신용보증재단)","경남신용보증재단",
    "https://www.bizinfo.go.kr/see/seeh/selectSmesPblancView.do?pblancId=PBLN_000000000110103","2.5%","취급 금융기관에 확인 (2025년 공고 기준 1년간 연 2.5% 이자 지원)"],
  ["305","kinfa","햇살론 플러스(자영업자)","새마을금고중앙회",
    "https://www.kfcc.co.kr/newsCenter/newsCenterDetail.do?no=2285","기준금리 + 2.5%","기준금리 + 가산금리 최대 2.5%p"],
])("금리 안내 교정은 같은 상품과 원문에서만 기존 알림값을 유지한다 %s %s",async(source_id,source_code,title,source,source_url,old,rate)=>{
  const row = {source_id,source_code,title,source,source_url,loan_amount:"5000만원",interest_rate:rate};
  async function read(change: Partial<typeof row>) {
    result.mockResolvedValueOnce({data:{...row,...change}});
    const response = await request("loan");
    expect(response.status).toBe(200);
    return (await response.json()).amount;
  }
  const before = await read({interest_rate:old});
  expect(await read({})).toBe(before);
  for (const change of [{source_id:"999"},{source_code:"other"},{title:"다른 상품"},{source:"다른 기관"},
    {source_url:source_url+"1"},{interest_rate:rate.replace(/\d+\.\d+/, "3.7")},{loan_amount:"5100만원"}])
    expect(await read(change)).not.toBe(before);
});
const riceOld = { source_code: "local-welfare", source_id: "WLF00006804",
  source_url: "https://www.bokjiro.go.kr/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do?wlfareInfoId=WLF00006804&wlfareInfoReldBztpCd=02",
  duplicate_of_id: "f8a186dc-6972-4dd8-bfe6-b6d3f2567acb", benefits: "현물지급", target: "다자녀" };
const riceMain = { source_code: "press_l2_confirm", source_id: "e460ed21-ec3d-423d-bbdf-5b0335542e24",
  source_url: "https://www.pocheon.go.kr/www/selectBbsNttView.do?bbsNo=5014&nttNo=807649&key=3731&pageUnit=10&pageIndex=1",
  apply_start: "2027-03-01", apply_end: "2027-03-31", benefits: "포천 쌀" };
const riceId = "665d9d95-83fa-4605-9ce5-5a039073f857";
it("포천시 기존 주소는 대표 일정을 읽되 연결만으로 금액·조건 변경을 알리지 않는다", async () => {
  result.mockResolvedValueOnce({ data: { ...riceOld, duplicate_of_id: null } })
    .mockResolvedValueOnce({ data: riceOld }).mockResolvedValueOnce({ data: riceMain });
  const before = await (await request("welfare", riceId)).json();
  const response = await request("welfare", riceId);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ deadline: "2027-03-31", amount: before.amount, conditions: before.conditions });
});
it.each([
  [{ source_url: "https://example.org" }, {}], [{ serv_id: "WLF00000001" }, {}],
  [{ duplicate_of_id: riceId }, {}], [{}, { source_id: "다른 번호" }],
  [{}, { source_url: riceMain.source_url + "0" }], [{}, { duplicate_of_id: riceId }],
  [{}, { source_code: "다른 기관" }], [{}, null],
])("검증하지 않은 포천시 연결은 차단한다 %j %j", async (old, main) => {
  result.mockResolvedValueOnce({ data: { ...riceOld, ...old } })
    .mockResolvedValueOnce({ data: main && { ...riceMain, ...main } });
  expect((await request("welfare", riceId)).status).toBe(404);
  result.mockReset();
});

it("같은 날의 명시된 마감 시각만 전달하고 기존 알림 비교값은 유지한다", async () => {
  const row = { apply_end: "2027-01-07" };
  result.mockResolvedValueOnce({data: row}).mockResolvedValueOnce({data: {...row,
    apply_method: "온라인 신청. 신청 마감: 2027년 1월 7일 오후 5시."}});
  const timed = () => request("welfare", "12345678-1234-1234-1234-123456789abc&includeTime=1");
  const old = await (await timed()).json();
  expect(old.closesAt).toBeNull();
  expect(await (await timed()).json()).toEqual({...old, closesAt: Date.parse("2027-01-07T17:00:00+09:00")});
  expect(select.mock.lastCall?.[0]).toContain("apply_method");
});

it("분기별 공고의 첫 마감 시각을 다른 회차에 적용하지 않는다", async () => {
  result.mockResolvedValueOnce({data: {...riceMain, apply_method:"신청 마감: 2027년 3월 31일 오후 5시."}});
  const data = await (await request("welfare", riceOld.duplicate_of_id + "&includeTime=1")).json();
  expect(data).not.toHaveProperty("closesAt");
  expect(data.quarterly).toBeDefined();
});

it.each([
  ["125","05020201","주거안정 월세대출","960만원","1.3~1.8% (고정금리)","1,440만원 이내(월 60만원 이내)","우대형 연 1.3%, 일반형 연 1.8%"],
  ["129","05020101","버팀목전세자금","수도권 12,000만원(신혼, 2자녀 30,000만원), 지방 8,000만원(신혼, 2자녀 20,000만원)","2.1~2.9% (변동금리)","일반가구 수도권 1.2억원·그 외 8천만원, 신혼가구 또는 2자녀 이상 가구 수도권 2.5억원·그 외 1.6억원 이내","연 2.5~3.5% (변동금리)"],
  ["130","05030601","신혼부부전용 구입자금","40000만원","2.15~3.25% (고정금리, 변동금리)","3.2억원 이내(2025년 6월 27일 이전 계약 체결 건은 4억원 이내)","기본 연 2.55~3.85% (소득·만기 등에 따라 달라짐)"],
])("주택기금 %s의 두 주소에서 교정만 알림을 유지하고 실제 변경은 감지한다",async (source_id,code,name,amount,rate,loan_amount,interest_rate)=>{
  const source = "주택도시보증공사";
  const origin = "https://nhuf.molit.go.kr/";
  const source_url = origin + "FP/FP05/FP" + code.slice(0,4) + "/FP" + code + ".jsp";
  const main = {source_id,source,source_code:"fsc",title:name+" ("+source+")",source_url,loan_amount,interest_rate};
  for (const legacy of [false,true]) {
    const read = async (row: typeof main) => {
      if (legacy) result.mockResolvedValueOnce({data:{...row,source_code:"kinfa",title:name,
        duplicate_of_id:"11111111-1111-1111-1111-111111111111",loan_amount:source_id==="129"?row.loan_amount:"최대 "+row.loan_amount}});
      result.mockResolvedValueOnce({data:row});
      const response = await request("loan");
      expect(response.status).toBe(200);
      return response.json();
    };
    const before = await read({...main,source_url:origin,loan_amount:amount,interest_rate:rate});
    expect(await read(main)).toEqual(before);
    for (const change of [{loan_amount:"새 한도"},{interest_rate:"새 금리"},{source_url:origin}])
      expect((await read({...main,...change})).amount).not.toBe(before.amount);
  }
});

it.each([
  ["104","우리 청년맞춤형 전세대출 (우리은행)","20000만원","신혼·자녀양육 가구 최대 3억원, 그 외 최대 2억원(임차보증금의 90% 및 개인별 보증 한도 이내)","https://spot.wooribank.com/pot/Dream?HOST_PRD_CD=2031305111100&PLM_PDCD=P020006110&PRD_CD=P020006110&cc=c010528%3Ac010531%3Bc012425%3Ac012399&withyou=POLON0055"],
  ["105","우리 청년맞춤형 월세대출 (우리은행)","1200만원","최대 1,200만원(월 최대 50만원, 월세 지급 예정액 및 대환대출 금액 이내)","https://spot.wooribank.com/pot/Dream?HOST_PRD_CD=2031305121100&PLM_PDCD=P020006111&PRD_CD=P020006111&cc=c010528%3Ac010531%3Bc012425%3Ac012399&withyou=POLON0055"],
])("우리은행 %s는 검수한 조건과 원문에서만 대표·이전 주소의 알림을 보존한다",async (source_id,title,oldLimit,loan_amount,source_url)=>{
  const interest_rate = "6개월 변동금리(2026년 12월 31일 우리은행 공시 기본금리 연 4.64%, 실제 적용금리는 영업점 확인)";
  const main = {source_id,title,source:"우리은행",source_code:"fsc",loan_amount,interest_rate,source_url};
  for (const legacy of [false,true]) {
    const read = async (row: typeof main) => {
      if (legacy) result.mockResolvedValueOnce({data:{...row,source_code:"kinfa",title:row.title.replace(" (우리은행)",""),
        duplicate_of_id:"11111111-1111-1111-1111-111111111111",loan_amount:row.loan_amount===oldLimit?"최대 "+oldLimit:row.loan_amount}});
      result.mockResolvedValueOnce({data:row});
      const response = await request("loan");
      expect(response.status).toBe(200);
      return response.json();
    };
    const before = await read({...main,source_url:"https://spot.wooribank.com",loan_amount:oldLimit,interest_rate:"3.47% (고정금리)"});
    expect(await read(main)).toEqual(before);
    for (const change of [{loan_amount:"새 한도"},{interest_rate:"새 금리"},{source_url:source_url+"1"},{title:"다른 상품"}])
      expect((await read({...main,...change})).amount).not.toBe(before.amount);
  }
});

it.each([
  ["288","강원신용보증재단","[과거 상품] 2025 강원특별자치도 소상공인 경영안정자금 협약보증(상반기) (강원신용보증재단)","https://www.gwsinbo.or.kr/board/board_view.php?view_id=121&board_name=product_end&page=1","5000만원","2%","5000만원","은행 약정금리 (2년간 이자 2% 지원)"],
  ["289","강원신용보증재단","[과거 상품] 2025 원주시 출연 소상공인 협약보증 (강원신용보증재단)","https://www.gwsinbo.or.kr/board/board_view.php?view_id=130&board_name=product_end&page=1","5000만원","3%","5000만원","은행 약정금리 (3년간 이자 3% 지원)"],
  ["293","강원신용보증재단","[과거 상품] 2025 강원특별자치도 소상공인 경영안정자금 협약보증(하반기) (강원신용보증재단)","https://www.gwsinbo.or.kr/board/board_view.php?view_id=120&board_name=product_end&page=1","5000만원","2%","5000만원","은행 약정금리 (2년간 이자 2% 지원)"],
  ["294","강원신용보증재단","[과거 상품] 2025 정선군 출연 소상공인 협약보증 (강원신용보증재단)","https://www.gwsinbo.or.kr/board/board_view.php?view_id=119&board_name=product_end&page=1","5000만원","3%","5000만원","은행 약정금리 (5년간 이자 3% 지원)"],
  ["210","강원신용보증재단","청년창업자금 무이자 대출지원","https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000121832","5000만원","은행별 상이 (변동금리)","1억원","은행별 상이 (변동금리)"],
  ["183","전북신용보증재단","전북 기술창업 활성화 특례보증 (전북신용보증재단)","https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000101229","9000만원","~2.68% (변동금리)","청년 최대 4,500만원 · 일반기술 최대 9,000만원","은행 약정금리 (2024년 공고 기준 8년간 이자 2.8% 지원)"],
  ["244","전북신용보증재단","고창군 희망더드림 특례보증 (전북신용보증재단)","https://www.jbcredit.or.kr/site/menu/MENU_000000000000040/board/view/NTT_005309","5000만원","2.1% (변동금리)","5000만원","연 약 1.84% 이내 (2026.2.3. 기준)"],
  ["245","전북신용보증재단","완주군 희망더드림 특례보증 (전북신용보증재단)","https://www.jbcredit.or.kr/site/menu/MENU_000000000000040/board/view/NTT_005345","5000만원","1.66% (변동금리)","5000만원","연 1.88% (2026.2.20. 기준)"],
  ["269","소상공인시장진흥공단","재도전특별자금 (소상공인시장진흥공단)","https://www.mss.go.kr/site/smba/ex/bbs/View.do?bcIdx=1072683&cbIdx=310&parentSeq=1072683","7000만원","5.11% (변동금리)","일반 7천만원 · 희망 1억원 · 도약 2억원 이내","정책자금 기준금리 + 일반 1.6·희망 0.6·도약 0.4%p (변동금리)"],
  ["271","소상공인시장진흥공단","민간투자연계형매칭융자 (소상공인시장진흥공단)","https://www.mss.go.kr/site/smba/ex/bbs/View.do?bcIdx=1072683&cbIdx=310&parentSeq=1072683","50000만원","3.91% (변동금리)","연간 민간투자금의 5배와 5억원 중 낮은 금액","정책자금 기준금리 + 0.4%p (변동금리)"],
  ["50","서민금융진흥원","햇살론유스 (서민금융진흥원)","https://www.kinfa.or.kr/financialProduct/hessalLoanYoos.do","1200만원","3.5% (고정금리)","1200만원","연 4% (사회적 배려 대상자 지원 후 연 1.9%, 보증료 별도)"],
  ["286","서민금융진흥원","햇살론119 (서민금융진흥원)","https://www.kinfa.or.kr/financialProduct/hessalLoanEmergency.do","2000만원","은행별 상이(6~7%)","3000만원","연 6% 이내 (은행별 상이, 보증료 연 0.5% 별도)"],
  ["32","광주신용보증재단","금융기관 협약보증 (광주신용보증재단)","https://www.keepioo.com/loan/798807f9-53b7-4852-ad64-a951399740ea/source","20000만원","은행별 상이 (변동금리)","광주·신한·하나은행 2억원 이내, 카카오뱅크·국민은행 1억원 이내","은행별 상이 (변동금리)"],
  ["54","서민금융진흥원","미소금융 창업자금_생계형차량 구입자금 (서민금융진흥원)","https://www.keepioo.com/loan/d6003a1f-c9fb-4afc-bdb9-901b5fde0820/source","2000만원","4.5% (변동금리)","2000만원","연 4.5% 변동 (거치 중 1천만원 이하 2%, 초과 4.5%)"],
  ["56","서민금융진흥원","미소금융 창업자금_창업초기 시설자금 (서민금융진흥원)","https://www.keepioo.com/loan/12ffad62-9214-4fc7-9376-88e1c674769e/source","2000만원","4.5% (변동금리)","2000만원","연 4.5% 변동 (거치 중 1천만원 이하 2%, 초과 4.5%)"],
  ["301","부산신용보증재단","코로나피해 소상공인 분할상환 특례보증 (부산신용보증재단)","https://www.mss.go.kr/site/smba/ex/bbs/View.do?bcIdx=1060593&cbIdx=86&parentSeq=1060593","10000만원","1%","10000만원","은행 약정금리에서 1%포인트 감면 (지원 대상)"],
  ["302","부산신용보증재단","2025년 부산시 임차 소상공인 지원 협약보증 (부산신용보증재단)","https://www.keepioo.com/loan/7f84963f-8e3c-4d64-a21f-3706ca429071/source","15000만원","1%","15000만원","취급은행 확인 (2025년 협약, 실제 적용금리 미확인)"],
  ["304","부산신용보증재단","햇살론 플러스 (부산신용보증재단)","https://www.keepioo.com/loan/4deb652c-36ee-45a6-849c-e963dfe95b7f/source","3000만원",null,"3000만원","협약 금융기관에 확인 (보증료 0.8% 별도)"],
])("금융상품 %s는 확인한 교정만 주소별 알림을 유지한다",async (source_id,source,title,source_url,limit,rate,correctLimit,correctRate)=>{
  const reverse = source_id === "210";
  const main = {source_id,source,title,source_url,source_code:reverse?"kinfa":"fsc",
    loan_amount:correctLimit,interest_rate:correctRate as string | null};
  for (const alias of [false,true]) {
    const read = async (row: typeof main) => {
      if (alias) result.mockResolvedValueOnce({data:{...row,source_code:reverse?"fsc":"kinfa",
        title:reverse?row.title+" ("+source+")":row.title.replace(" ("+source+")",""),
        duplicate_of_id:"9ea7f695-b264-44d3-826f-3e613be3b690",
        loan_amount:row.loan_amount.replace(/^최대 /,"").replace(/^(\d+만원)$/,reverse?"$1":"최대 $1")}});
      result.mockResolvedValueOnce({data:row});
      const response = await request("loan",reverse&&alias?"2ce15e43-ab55-49df-a733-745977cb629e":undefined);
      expect(response.status).toBe(200);
      return response.json();
    };
    const before = await read({...main,loan_amount:(reverse?"최대 ":"")+limit,interest_rate:rate});
    const fixed = {...main,loan_amount:reverse?"최대 "+correctLimit:correctLimit};
    expect(await read(fixed)).toEqual(before);
    for (const change of [{interest_rate:"연 7%"},{loan_amount:"6000만원"},{source_url:source_url+"1"},{title:"다른 상품"+(reverse?"":" ("+source+")")}])
      expect((await read({...fixed,...change})).amount).not.toBe(before.amount);
  }
});
