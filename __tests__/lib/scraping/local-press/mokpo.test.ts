import { describe, expect, it } from "vitest";
import { parseDetailBody, parseListPage } from "@/lib/scraping/local-press/mokpo";

const title = "하당동 방위협의회, 성금 기탁";
const path = "/www/mokpo_news/press_release/report_material";
const article = "하당동 방위협의회가 이웃돕기 성금을 기탁했다. 이번 행사는 지역 주민과 함께 행정복지센터에서 열렸다.";
const list = (url: string) =>
  `<div class="cont_box"><a href="${url}"><div class="title_box"><h3>${title}</h3></div></a>${article}</div></section>`;

describe("목포시 원문 수집", () => {
  it.each(["&amp;", "&"])("주소의 %s 기호를 정상 처리한다", separator => {
    const items = parseListPage(list(`${path}?idx=551663${separator}mode=view`));
    expect(items[0].sourceUrl).toBe(`https://www.mokpo.go.kr${path}?idx=551663&mode=view`);
  });

  it("외부 주소와 목록 보기를 제외한다", () => {
    expect(parseListPage(list(`https://example.org${path}?idx=1&mode=view`))).toEqual([]);
    expect(parseListPage(list(`${path}?idx=1&mode=list`))).toEqual([]);
  });

  it("잘못된 링크가 먼저 있어도 정상 상세를 한 번만 남긴다", () => {
    const correct = list(`${path}?mode=view&amp;idx=3&page=2`);
    const items = parseListPage(list(`${path}?idx=3&mode=list`) + correct + correct);
    expect(items.map(item => item.sourceUrl)).toEqual([
      `https://www.mokpo.go.kr${path}?idx=3&mode=view`,
    ]);
  });

  it("목록에 긴 요약이 있어도 본문으로 쓰지 않는다", () => {
    expect(parseDetailBody(list(`${path}?idx=1&amp;mode=view`))).toBeNull();
  });

  it("상세의 본문만 읽고 사진 설명과 첨부 파일은 제외한다", () => {
    const html = `<div class="viewbox"><div class="image_viewbox">사진</div>
      <div class="text_viewbox"><br />${article}<br /></div></div>
      <div class="file_viewbox">첨부 파일</div>`;
    expect(parseDetailBody(html)).toBe(article);
  });

  it("너무 짧거나 끊긴 본문은 보류한다", () => {
    expect(parseDetailBody('<div class="text_viewbox">단문</div>')).toBeNull();
    expect(parseDetailBody(`<div class="text_viewbox">${article}`)).toBeNull();
  });
});
