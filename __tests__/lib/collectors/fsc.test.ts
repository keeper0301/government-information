import { afterEach, expect, it, vi } from "vitest";
import fsc from "@/lib/collectors/fsc";

afterEach(() => vi.unstubAllGlobals());

const agency = "신용회복위원회";
const online = ", 사이버지부 상담(cyber.ccrs.or.kr)";
const main = "신용회복위원회 대표번호 1375" + online;
const center = "상담센터 1600-5500" + online;
const card = "신용카드 사랑가득론";

it.each([
  ["85", "개인회생론", main, "채무상담 대표번호 1375" + online],
  ["83", card, center, "채무상담 대표번호 1375 · 상품 원문 " + center],
  ["83", "다른 상품", center, center],
  ["85", "개인회생론", center, center],
  ["83", card, main, "채무상담 대표번호 1375" + online],
  ...[main.replace("1375", "1376"), main.replace("cyber.", "new."), main + " 내선 2",
    center.replace("5500", "5501"), center.replace("cyber.", "new.")].map(text => ["83", card, text, text]),
])("금융위 %s %s의 상담 안내와 원문을 구분한다 %s", async (snq, finPrdNm, text, expected) => {
  const cnpl = text.replace("(", "&#40;").replace(")", "&#41;");
  const raw = { basYm: "202612", snq, finPrdNm, ofrInstNm: agency, hdlInst: agency, cnpl };
  vi.stubGlobal("fetch", async () => Response.json({ response: { body: { totalCount: 1, items: { item: [raw] } } } }));
  const { value } = await fsc.fetch({ lastFetchedAt: null }).next();
  expect(value).toMatchObject({
    sourceId: snq, rawPayload: raw, description: expect.stringContaining("문의: " + expected),
    applyMethod: agency + " (문의: " + expected + ")",
  });
});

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
  ["다른 기관", main, main],
  ["다른 기관", center, center],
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
  const raw = { basYm: "202611", snq: "303", finPrdNm: "상품", ofrInstNm: agency, cnpl: contact };
  vi.stubGlobal("fetch", async () => Response.json({ response: { body: { totalCount: 1, items: { item: [raw] } } } }));
  const { value } = await fsc.fetch({ lastFetchedAt: null }).next();
  expect(value).toMatchObject({
    sourceId: "303",
    description: expect.stringContaining("문의: " + expected),
    applyMethod: "문의: " + expected,
    rawPayload: raw,
  });
});

it("번호가 없는 상품도 실제 저장 주소가 중복되면 전부 보류한다", async () => {
  const item = {basYm:"202611",finPrdNm:"같은 상품",ofrInstNm:"제공기관"};
  vi.stubGlobal("fetch", async () => Response.json({response:{body:{totalCount:2,items:{item:[item,item]}}}}));
  await expect(fsc.fetch({lastFetchedAt:null}).next()).rejects.toThrow(/중복/);
});

it.each([["320","최대 10000만원"],["999","최대 10000"]])("단위를 대조한 상품에만 만원을 붙인다 %s", async (snq,amount) => {
  const item = {basYm:"202611",snq,finPrdNm:"상품",lnLmt:"최대 10000"};
  vi.stubGlobal("fetch", async () => Response.json({response:{body:{totalCount:1,items:{item}}}}));
  expect((await fsc.fetch({lastFetchedAt:null}).next()).value).toMatchObject({loanAmount:amount});
});

it("첫 쪽에서 기준월을 읽고 해당 월 300번째 이후의 상품도 가져온다", async () => {
  const rows = Array.from({length:329},(_,i)=>({snq:String(i+1),finPrdNm:"상품",basYm:"202611",prdExisYn:i===1?"N":"Y"}));
  const get = vi.fn(async (url:string) => {
    const monthly = new URL(url).searchParams.get("basYm")==="202611";
    return Response.json({response:{body:{items:{item:monthly?rows:rows.slice(0,1)},totalCount:monthly?329:11461}}});
  });
  vi.stubGlobal("fetch",get);
  const ids = [];
  for await (const row of fsc.fetch({lastFetchedAt:null})) ids.push(row.sourceId);
  expect(ids).toHaveLength(328);
  expect(ids).toContain("329");
  expect(ids).not.toContain("2");
  expect(get).toHaveBeenCalledTimes(2);
});
it.each(["202610","202611"])("월 혼입 또는 같은 번호 중복 시 첫 상품부터 보류 %s",async basYm=>{
  const items = [{snq:"1",finPrdNm:"상품",basYm:"202611"},{snq:"1",finPrdNm:"상품",basYm}];
  vi.stubGlobal("fetch",async()=>Response.json({response:{body:{items:{item:items},totalCount:2}}}));
  await expect(fsc.fetch({lastFetchedAt:null}).next()).rejects.toThrow(/금융위/);
});

it("조건부 재대출 금리를 일반 금리보다 먼저 표시하지 않는다", async () => {
  const raw = {basYm:"202611",snq:"280",finPrdNm:"불법사금융예방대출",ofrInstNm:"서민금융진흥원",
    irt:"4.5%",irtCtg:"일반 12.5 / 사회적배려대상자 9.9 완제자&#40;최소 6개월 이상 이용&#41; 재대출 4.5"};
  vi.stubGlobal("fetch", async () => Response.json({response:{body:{totalCount:1,items:{item:[raw]}}}}));
  const {value} = await fsc.fetch({lastFetchedAt:null}).next();
  if (!value) throw new Error("금융위 상품 누락");
  expect(value.interestRate).toBe("일반 연 12.5% / 사회적배려대상자 연 9.9% / 최소 6개월 이상 이용 후 완제자 재대출 연 4.5%");
  expect(value.description).toContain("금리: " + value.interestRate);
  expect(value.rawPayload).toEqual(raw);
});

it.each(["300", ""])("금융위 괄호를 복원하며 상품 번호와 원문을 보존한다 %s", async snq => {
  const raw = { basYm:"202611",snq, finPrdNm:"보증부 서민대출&#40;햇살론&#41;", ofrInstNm:"대전신용보증재단",
    lnLmt:"운영자금&#40;동일기업당 2000이내&#41;", rltSite:"https://example.com/a&#40;b&#41;" };
  vi.stubGlobal("fetch", async () => Response.json({response:{body:{totalCount:1,items:{item:[raw]}}}}));
  const {value} = await fsc.fetch({lastFetchedAt:null}).next();
  expect(value).toMatchObject({
    sourceId:snq || raw.ofrInstNm + "-" + raw.finPrdNm, rawPayload:raw,
    title:"보증부 서민대출(햇살론) (대전신용보증재단)",
    loanAmount:"운영자금(동일기업당 2000이내)", applyUrl:raw.rltSite
  });
});
