import { afterEach, expect, it, vi } from "vitest";
import fsc from "@/lib/collectors/fsc";

afterEach(() => vi.unstubAllGlobals());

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
