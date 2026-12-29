import { createRequire } from "node:module";
import { load } from "cheerio";
import { describe, expect, it, vi } from "vitest";
import collector from "@/lib/collectors/semas-policy-fund";

// 운영 서버와 웹 제작 도구가 서로 다른 방식으로 수집기를 불러올 수 있다.
const requireFromHere = createRequire(import.meta.url);
const commonLoad: typeof load = requireFromHere("cheerio").load;

for (const [mode, parse] of [["웹", load], ["서버", commonLoad]] as const) {
  describe(mode + " 정책 문서 수집", () => {
    it("게시판에서 중복 선택을 제외하고 제목과 원문 주소를 보존한다", () => {
      const $ = parse(`<ul class="list board-list">
        <li><a href="/notice/1">청년 지원 공고</a></li>
        <li><a href="/notice/2">소상공인 지원 공고</a></li></ul>`);
      const rows = $("table tbody tr, ul.list li, .board-list li, .notice-list li");
      expect(rows).toHaveLength(2);
      const first = rows.first().find("a").first();
      expect(first.text()).toBe("청년 지원 공고");
      expect(first.attr("href")).toBe("/notice/1");
      expect(rows.eq(1).prev().text()).toBe(first.text());
    });

    it("중첩된 영역에서 불필요한 문구를 제거하고 본문을 한 번만 읽는다", () => {
      const $ = parse("<main><article>신청 조건<aside>메뉴</aside><p>거주 요건</p></article></main>");
      $("aside").remove();
      expect($("main, article").find("p").toArray()).toHaveLength(1);
      expect($("article").text()).toBe("신청 조건거주 요건");
    });
  });
}

it("중복과 하위 항목 제거는 보안 수정된 함수에 맡긴다", () => {
  const { removeSubsets } = requireFromHere("domutils");
  expect(removeSubsets).toBe(requireFromHere("domutils-secure").removeSubsets);
  const $ = load("<article><p>지원 대상</p></article><aside>참고</aside>");
  const [article, paragraph, aside] = $("article,p,aside").toArray();
  expect(removeSubsets([paragraph, article, article, aside])).toEqual([article, aside]);
});

it("정책자금 수집기로 공고 번호와 원문 주소를 한 번만 추출한다", async () => {
  const html = `<ul class="board-list list"><li>
    <a href="/notice?seq=42">소상공인 정책자금 신청 안내</a></li></ul>`;
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(html));
  try {
    const rows = [];
    for await (const row of collector.fetch({ lastFetchedAt: null })) rows.push(row);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      sourceId: "42",
      title: "소상공인 정책자금 신청 안내",
      sourceUrl: "https://ols.semas.or.kr/notice?seq=42",
    });
  } finally {
    request.mockRestore();
  }
});
