import { afterEach, expect, it, vi } from "vitest";
import collector from "@/lib/collectors/nhis";

afterEach(() => vi.unstubAllGlobals());

it("공식 게시물 번호로 중복을 없애고 공지 표시와 제목 속 날짜를 구분한다", async () => {
  const link = "?mode=view&articleNo=11016196";
  const row = (href: string, title = "건강생활실천지원금제 안내(2026.01.01)") =>
    `<tr><td><a class="a-link" href="${href}"><span>[공지]</span> ${title}</a></td>
    <td>2026.12.28</td><td>500</td></tr>`;
  vi.stubGlobal("fetch", async () => new Response(`<table><tbody>${row(link)}${row(link)}
    ${row("https://example.org/" + link + "1")}${row(link+"2", "요양급여비용 지급예정일 안내")}
    ${row(link+"3", "장기요양 보험료율 안내")}</tbody></table>`));
  const rows = [];
  for await (const item of collector.fetch({ lastFetchedAt: null })) rows.push(item);
  expect(rows).toMatchObject([{ sourceId: "11016196", publishedAt: "2026-12-28",
    title: "건강생활실천지원금제 안내(2026.01.01)",
    sourceUrl: "https://www.nhis.or.kr/nhis/together/wbhaea01000m01.do" + link }]);
});

it("게시판 구조를 찾지 못하면 실패를 알린다", async () => {
  vi.stubGlobal("fetch", async () => new Response("<main>점검 중</main>"));
  await expect(collector.fetch({ lastFetchedAt: null }).next()).rejects.toThrow();
});
