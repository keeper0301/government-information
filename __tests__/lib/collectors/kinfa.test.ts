import { afterEach, expect, it, vi } from "vitest";
import kinfa from "@/lib/collectors/kinfa";

afterEach(() => vi.unstubAllGlobals());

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
