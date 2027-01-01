import { afterEach, expect, it, vi } from "vitest";
import kinfa from "@/lib/collectors/kinfa";

afterEach(() => vi.unstubAllGlobals());

const oldList = "지역신용보증재단: (서울) 1588-6119, (경기) 1577-5900, (경남) 055-212-1250, (제주) 064-758-5740";
const newList = "지역신용보증재단: (서울) 1577-6119, (경기) 1577-5900, (경남) 1644-2900, (제주) 064-750-4800";
const otherList = "지역신용보증재단: (경기) 1588-6119, (서울) 1588-61190, (제주) 064-758-5740 내선 2";

const gyeonggi = "경기신용보증재단 각 영업점 1577-5900경기도 지역금융과 031-8030-4723, 4724";
const market = "경기신용보증재단 각 영업점 1577-5900경기도시장상권진흥원 1600-8001경기도 지역금융과 031-8030-4723, 4724";
const daegu = "죽전지점 : 053-560-6400유통단지지점 : 053-601-5255범어동지점 : 053-744-6500월배지점 : 053-639-4343동지점 : 053-982-7500중앙지점 : 053-256-0300서지점 : 053-571-2500";
const separatedDaegu = "죽전지점 : 053-560-6400 / 유통단지지점 : 053-601-5255 / 범어동지점 : 053-744-6500 / 월배지점 : 053-639-4343 / 동지점 : 053-982-7500 / 중앙지점 : 053-256-0300 / 서지점 : 053-571-2500";

const chungbukContact = "충북기업진흥원 2027년 공통 문의 · 자금 상담 043-230-9751, 043-230-9729 / 온라인 시스템 문의 043-230-9752~9754, 043-230-9729";
const otherContacts = ["충북기업진흥원(043-230-9751~10)", "충북기업진흥원(043-230-9751~6) 내선 2", "충북기업진흥원(043-230-9751)"];

it.each([
  ...["6", "7", "8", "9"].map(end => [
    "충청북도기업진흥원", "충북기업진흥원(043-230-9751~" + end + ")", chungbukContact,
  ]),
  ...otherContacts.map(contact => ["충청북도기업진흥원", contact, contact]),
  ["충청북도기업진흥원", chungbukContact, chungbukContact],
  ["다른 기관", "충북기업진흥원(043-230-9751~6)", "충북기업진흥원(043-230-9751~6)"],
  ["경기신용보증재단", gyeonggi, "경기신용보증재단 각 영업점 1577-5900 / 경기도 지역금융과 031-8030-4723, 4724"],
  ["경기신용보증재단", market, "경기신용보증재단 각 영업점 1577-5900 / 경기도시장상권진흥원 1600-8001 / 경기도 지역금융과 031-8030-4723, 4724"],
  ["대구신용보증재단", daegu, separatedDaegu],
  ["대구신용보증재단", separatedDaegu, separatedDaegu],
  ["경기신용보증재단", daegu, daegu],
  ["대구신용보증재단", market, market],
  ["경기신용보증재단", gyeonggi + " 내선 2", gyeonggi + " 내선 2"],
  ["대구신용보증재단", daegu + " 내선 2", daegu + " 내선 2"],
  ["광주신용보증재단", "광주신용보증재단 062-950-0000", "광주신용보증재단 062-950-0011"],
  ["다른 기관", "광주신용보증재단 062-950-0000", "광주신용보증재단 062-950-0000"],
  ["광주신용보증재단", "광주신용보증재단 062-950-0011", "광주신용보증재단 062-950-0011"],
  ["광주신용보증재단", "광주신용보증재단 062-950-0000 내선 2", "광주신용보증재단 062-950-0000 내선 2"],
  ...["0", "1", "2", "3"].map(digit => [
    "신협", "신용협동중앙회 고객지원센터1566-60001644-600" + digit, "신협 전자금융콜센터 1566-6000 / 1644-6000",
  ]),
  ["신협", "신용협동중앙회 고객지원센터1566-60001644-6004", "신용협동중앙회 고객지원센터1566-60001644-6004"],
  ["신협", "1644-6000", "1644-6000"],
  ["다른 기관", "신용협동중앙회 고객지원센터1566-60001644-6001", "신용협동중앙회 고객지원센터1566-60001644-6001"],
  ["SGI서울보증", "033-370-2627", "취급 저축은행 고객센터"],
  ["SGI서울보증", "1397", "1397"],
  ["영월군", "033-370-2627", "033-370-2627"],
  ["지역신용보증재단", oldList, newList],
  ["지역신용보증재단", newList, newList],
  ["지역신용보증재단", otherList, otherList],
  ["다른 기관", oldList, oldList],
  ["지역신용보증재단", "개별 문의: (서울) 1588-6119", "개별 문의: (서울) 1588-6119"],
  ["경남신용보증재단", "055-715-5130", "1644-2900"],
  ["다른 기관", "055-715-5130", "055-715-5130"],
  ["경남신용보증재단", "055-715-5118", "055-715-5118"],
  ["경남신용보증재단", "1644-2900", "1644-2900"],
])("%s 문의처 %s 중 확인된 오류만 교정한다", async (agency, contact, expected) => {
  const xml = "<totalCount>1</totalCount><item><seq>303</seq><finprdnm>상품</finprdnm>" +
    `<ofrinstnm>${agency}</ofrinstnm><cnpl>${contact}</cnpl></item>`;
  vi.stubGlobal("fetch", async () => new Response(xml));
  const { value } = await kinfa.fetch({ lastFetchedAt: null }).next();
  expect(value).toMatchObject({
    sourceId: "303",
    description: expect.stringContaining("문의: " + expected),
    applyMethod: "문의: " + expected,
  });
});

function page(total: number, start: number, count: number) {
  const items = Array.from({length:count}, (_,i) =>
    `<item><seq>${i+start}</seq><finprdnm>상품</finprdnm></item>`).join("");
  return new Response(`<totalCount>${total}</totalCount>${items}`);
}

it("두 번째 쪽이 겹치는 포털에서 318건을 한 번에 수집한다",async()=>{
  const get = vi.fn(async (url:string)=>{
    const query = new URL(url).searchParams;
    if (Number(query.get("numOfRows")) >= 318) return page(318,1,318);
    return query.get("pageNo")==="1" ? page(318,1,100) : page(318,101,200);
  });
  vi.stubGlobal("fetch",get);
  const ids = [];
  for await (const item of kinfa.fetch({lastFetchedAt:null})) ids.push(item.sourceId);
  expect(ids).toEqual(Array.from({length:318},(_,i)=>String(i+1)));
  expect(get).toHaveBeenCalledTimes(1);
});

it("전체 건수가 있는데 첫 쪽이 비었으면 추가 요청을 보내지 않는다",async()=>{
  const get = vi.fn(async()=>page(318,1,0));
  vi.stubGlobal("fetch",get);
  await expect(kinfa.fetch({lastFetchedAt:null}).next()).rejects.toThrow(/1쪽, 목록 형식/);
  expect(get).toHaveBeenCalledTimes(1);
});

it("제공처가 쪽당 건수를 제한해도 중복 없이 전부 확인해야 전달한다",async()=>{
  const get = vi.fn().mockResolvedValueOnce(page(101,1,100)).mockResolvedValueOnce(page(101,101,1));
  vi.stubGlobal("fetch",get);
  const ids = [];
  for await (const row of kinfa.fetch({lastFetchedAt:null})) ids.push(row.sourceId);
  expect(ids).toHaveLength(101);
  expect(new URL(get.mock.calls[1][0]).searchParams.get("numOfRows")).toBe("100");
});

it.each(["번호 중복","번호 누락","초과 응답"])("%s 시 한 건도 전달하지 않는다",async problem=>{
  const id = problem==="번호 누락" ? "" : problem==="번호 중복" ? "1" : "2";
  const total = problem==="초과 응답" ? 1 : 2;
  const xml = `<totalCount>${total}</totalCount><item><seq>1</seq><finprdnm>첫 상품</finprdnm></item>`+
    `<item><seq>${id}</seq><finprdnm>다른 상품</finprdnm></item>`;
  vi.stubGlobal("fetch",async()=>new Response(xml));
  await expect(kinfa.fetch({lastFetchedAt:null}).next()).rejects.toThrow(/서민금융/);
});

it("서민금융도 재대출 조건을 구분하고 원문에 금리가 없으면 수치를 만들지 않는다", async () => {
  const xml = "<totalCount>2</totalCount><item><seq>280</seq><finprdnm>상품</finprdnm>" +
    "<irt>4.5</irt><irtCtg>일반 12.5 / 사회적배려대상자 9.9 완제자&#40;최소 6개월 이상 이용&#41; 재대출 4.5</irtCtg></item>" +
    "<item><seq>281</seq><finprdnm>다른 상품</finprdnm></item>";
  vi.stubGlobal("fetch", async () => new Response(xml));
  const products = kinfa.fetch({lastFetchedAt:null});
  expect((await products.next()).value).toMatchObject({interestRate:expect.stringMatching(/^일반 연 12\.5%.*재대출 연 4\.5%$/)});
  expect((await products.next()).value).toMatchObject({interestRate:null,loanAmount:null});
});

it.each([
  ["특정금리", "별도 협의", "특정금리", "별도 협의"],
  ["3.5%", "최대 100만원", "3.5%", "최대 100만원"],
  ["2.5~4", "1,500", "2.5~4%", "최대 1,500만원"],
  ["9% 이내", "최대 10000", "9% 이내", "최대 10000만원"],
  ["은행별 상이", "2000 * 같은 기업 당 보증금액 7000 이내", "은행별 상이", "최대 2000만원 · 같은 기업당 보증금액 7000만원 이내"],
  ["은행별 상이", "100만원", "은행별 상이", "100만원"],
])("숫자에만 단위를 보충하고 원자료는 그대로 둔다 %s", async (rate, limit, expected, amount) => {
  const xml = "<totalCount>1</totalCount><item><seq>7</seq><finprdnm>상품</finprdnm>" +
    "<irt>" + rate + "</irt><lnlmt>" + limit + "</lnlmt></item>";
  vi.stubGlobal("fetch", async () => new Response(xml));
  const {value} = await kinfa.fetch({lastFetchedAt:null}).next();
  if (!value?.description) throw new Error("서민금융 상품 설명 누락");
  expect(value).toMatchObject({interestRate:expected,loanAmount:amount,rawPayload:{rate,limitRaw:limit}});
  expect(value.description.split("\n")).toContain("금리: " + expected);
  expect(value.description).toContain("대출한도: " + amount + "\n");
});

async function product(fields: string) {
  const xml = "<totalCount>1</totalCount><item><seq>327</seq><finprdnm>상품</finprdnm>" +
    fields + "<rdptmthd>분할상환</rdptmthd></item>";
  vi.stubGlobal("fetch", async () => new Response(xml));
  const {value} = await kinfa.fetch({lastFetchedAt:null}).next();
  if (!value?.description) throw new Error("상품 누락");
  return value;
}

it.each([
  ["6개월", "6개월"], ["~5년", "~5년"], ["은행별 상이", "은행별 상이"],
  ["6(개월)", "6(개월)"], ["6(단위: 개월)", "6(단위: 개월)"],
  ["5(시설자금: 5년 초과 가능)", "5년(시설자금: 5년 초과 가능)"],
  ["소득발생시 상환", "소득발생시 상환"], ["5.5", "5.5년"], ["1~5", "1~5년"],
  ["4, 5", "4, 5년"], ["5&amp;#40;1년 단위 선택 가능&amp;#41;", "5년(1년 단위 선택 가능)"],
  ["5(최대 60개월, 보증기간 이내)", "5년(최대 60개월, 보증기간 이내)"],
  ["시설 5년운전 2년", "시설 5년 · 운전 2년"], ["(운전) 5(시설) 8", "운전 5년 · 시설 8년"],
  ["-", null], ["", null],
])("기간과 상환방식을 구분한다 %s", async (term, expected) => {
  const row = await product(`<maxtotlntrm>${term}</maxtotlntrm>`);
  expect(row.repaymentPeriod).toBe(expected);
  expect(row.description).toContain("상환방식: 분할상환");
  if (expected) expect(row.description?.split("\n")).toContain("최대 대출기간: " + expected);
  else expect(row.description).not.toContain("최대 대출기간");
});

it.each([
  ["~19.99", "~19.99%", "2,000~3,000", "2,000~3,000만원"],
  ["은행금리-1.8", "은행금리-1.8%", "학기당 200", "학기당 200만원"],
  ["기준금리 + 2.5", "기준금리 + 2.5%", "운영자금 최대 2000, 창업자금 5000", "운영자금 최대 2000만원, 창업자금 5000만원"],
  ["학자금2, 그 외 4", "학자금 2%, 그 외 4%", "학자금 1000, 그 외 1500", "학자금 1000만원, 그 외 1500만원"],
  ["5(중저신용) , 4(고신용)", "중저신용 5% · 고신용 4%", "(시설) 50,000(운전) 20,000", "시설 50,000만원 · 운전 20,000만원"],
  ["1.5 / 2.6", "1.5% / 2.6%", "100만원", "100만원"],
  ["은행별 상이(10.5이하)", "은행별 상이(10.5% 이하)", "최대 1~2", "최대 1~2만원"],
  ["은행별 상이(6~7)", "은행별 상이(6~7%)", "2억원~3억원", "2억원~3억원"],
  ["2년간 2~3", "2년간 2~3%", "본건 100원", "본건 100원"],
  ["~CD3개월물 + 1.5", "~CD3개월물 + 1.5%", "별도 협의", "별도 협의"],
  ["최초 5년간 1.35년 이후 2.3", "최초 5년간 1.35년 이후 2.3", "5,00010,000", "5,00010,000"],
  ["기준금리 + 2.5%p", "기준금리 + 2.5%p", "최대 2억원", "최대 2억원"],
])("금리와 한도는 확인된 단위만 보충한다 %s", async (rate, expected, limit, amount) => {
  const row = await product(`<irt>${rate}</irt><lnlmt>${limit}</lnlmt>`);
  expect(row).toMatchObject({interestRate:expected,loanAmount:amount,rawPayload:{rate,limitRaw:limit}});
  expect(row.description?.split("\n")).toContain("금리: " + expected);
  expect(row.description?.split("\n")).toContain("대출한도: " + amount);
});
