import { afterEach, expect, it, vi } from "vitest";
import fsc from "@/lib/collectors/fsc";

afterEach(() => vi.unstubAllGlobals());

it("조건부 재대출 금리를 일반 금리보다 먼저 표시하지 않는다", async () => {
  const raw = {snq:"280",finPrdNm:"불법사금융예방대출",ofrInstNm:"서민금융진흥원",
    irt:"4.5%",irtCtg:"일반 12.5 / 사회적배려대상자 9.9 완제자&#40;최소 6개월 이상 이용&#41; 재대출 4.5"};
  vi.stubGlobal("fetch", async () => Response.json({response:{body:{items:{item:[raw]}}}}));
  const {value} = await fsc.fetch({lastFetchedAt:null}).next();
  if (!value) throw new Error("금융위 상품 누락");
  expect(value.interestRate).toBe("일반 연 12.5% / 사회적배려대상자 연 9.9% / 최소 6개월 이상 이용 후 완제자 재대출 연 4.5%");
  expect(value.description).toContain("금리: " + value.interestRate);
  expect(value.rawPayload).toEqual(raw);
});

it.each(["300", ""])("금융위 괄호를 복원하며 상품 번호와 원문을 보존한다 %s", async snq => {
  const raw = { snq, finPrdNm:"보증부 서민대출&#40;햇살론&#41;", ofrInstNm:"대전신용보증재단",
    lnLmt:"운영자금&#40;동일기업당 2000이내&#41;", rltSite:"https://example.com/a&#40;b&#41;" };
  vi.stubGlobal("fetch", async () => Response.json({response:{body:{items:{item:[raw]}}}}));
  const {value} = await fsc.fetch({lastFetchedAt:null}).next();
  expect(value).toMatchObject({
    sourceId:snq || raw.ofrInstNm + "-" + raw.finPrdNm, rawPayload:raw,
    title:"보증부 서민대출(햇살론) (대전신용보증재단)",
    loanAmount:"운영자금(동일기업당 2000이내)", applyUrl:raw.rltSite
  });
});
