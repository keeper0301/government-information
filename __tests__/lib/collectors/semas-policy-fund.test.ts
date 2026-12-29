import { afterEach, expect, it, vi } from "vitest";
import collector from "@/lib/collectors/semas-policy-fund";

afterEach(() => vi.unstubAllGlobals());

const notice = { bltwtrSeq: 426, bbsTypeCd: "01", frstRegDt: "2026-11-24",
  bltwtrTitNm: "소상공인 정책자금 융자계획 공고(수정)" };

it("직접·대리대출의 공통 공고를 한 번만 읽고 행정 안내는 제외한다", async () => {
  const types: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    const type = new URLSearchParams(String(options.body)).get("type") ?? "";
    types.push(type);
    return Response.json({ result: type === "1" ? [notice,
      { ...notice, bltwtrSeq: 428, bltwtrTitNm: "로그인 변경 안내" },
      { ...notice, bltwtrSeq: 327, bltwtrTitNm: "정책자금 공통 신청서식 게시" }]
      : [notice, { ...notice, bltwtrSeq: 326, bltwtrTitNm: "대리대출 접수 안내" }] }, { status: 201 });
  });
  const rows = [];
  for await (const item of collector.fetch({ lastFetchedAt: null })) rows.push(item);
  expect(types).toEqual(["1", "2"]);
  expect(rows).toMatchObject([{ sourceId: "426", publishedAt: "2026-11-24",
    sourceUrl: "https://ols.semas.or.kr/ols/man/SMAN052M/page.do?bltwtrSeq=426&bbsTypeCd=01" },
    { sourceId: "326" }]);
});

it("두 번째 게시판 실패 시 첫 쪽만 전달하지 않는다", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ result: [notice] }))
    .mockResolvedValueOnce(new Response("점검 중")));
  await expect(collector.fetch({ lastFetchedAt: null }).next()).rejects.toThrow();
});


it("같은 해 융자계획 수정본은 최신 순으로 구분하고 지난 모집 월은 제외한다", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-01T00:00:00+09:00") });
  try {
    vi.stubGlobal("fetch", async () => Response.json({ result: [
      { ...notice, bltwtrSeq: 392, frstRegDt: "2026-07-29", bltwtrTitNm: "2026년 " + notice.bltwtrTitNm },
      { ...notice, bltwtrTitNm: "2026년도 " + notice.bltwtrTitNm },
      { ...notice, bltwtrSeq: 409, bltwtrTitNm: "2026년 10월 신용취약소상공인자금 신청안내" },
      { ...notice, bltwtrSeq: 410, bltwtrTitNm: "2026년 4분기 혁신성장촉진자금 신청안내" },
    ] }));
    const rows = [];
    for await (const item of collector.fetch({ lastFetchedAt: null })) rows.push(item.sourceId);
    expect(rows.sort()).toEqual(["410", "426"]);
  } finally {
    vi.useRealTimers();
  }
});
