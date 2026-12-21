import { afterEach, expect, it, vi } from "vitest";
import kinfa from "@/lib/collectors/kinfa";

afterEach(() => vi.unstubAllGlobals());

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
