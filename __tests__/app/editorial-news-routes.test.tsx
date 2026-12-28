import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EDITORIAL_NEWS } from "@/lib/editorial-news-data";
const newsPage = async (props: Parameters<typeof import("@/app/news/page").default>[0]) => (await import("@/app/news/page")).default(props);
const state = vi.hoisted(() => ({ published: false, adsReview: true }));
vi.mock("@/lib/adsense-review-mode", () => ({ get ADSENSE_REVIEW_MODE() { return state.adsReview; } }));
vi.mock("@/lib/editorial-news", async () => {
  const { EDITORIAL_NEWS } = await import("@/lib/editorial-news-data");
  return {
    getNewsSnapshot: () => "미검수", getPublishedNews: () => state.published ? EDITORIAL_NEWS : [],
    getPublishedNewsBySlug: (slug: string) => state.published ? EDITORIAL_NEWS.find(item => item.slug === slug) : undefined,
    getPublishedNewsReview: () => state.published ? { reviewer: "운영자", reviewedAt: "2026-10-09T10:00:00Z", publishedAt: "2026-10-05T14:00:00Z" } : undefined,
  };
});
// 재심사 페이지에서 자동 수집 자료를 조회하면 검사를 실패시킵니다.
vi.mock("@/lib/supabase/server", () => ({ createClient: () => { throw new Error("미검수 자료 조회 금지"); } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("미검수 자료 조회 금지"); } }));
// 검수된 정책·블로그 조회는 별도 시험에서 검증합니다. 원시 뉴스 조회 금지는 유지합니다.
vi.mock("@/lib/search-sitemap", () => ({ loadReviewedSearchPages: async () => [] }));
vi.mock("@/lib/policy-guides", () => ({ getGuides: async () => [] }));
afterEach(() => { state.published = false; state.adsReview = true; });
describe("재심사 정책뉴스 화면", () => {
  it("휴대폰에서 조건을 건너뛰고 검색 결과 또는 빈 결과 안내로 이동한다", async () => {
    const { EditorialNewsIndex } = await import("@/components/news/editorial-news-pages");
    const listed = [EDITORIAL_NEWS[0], EDITORIAL_NEWS[0], EDITORIAL_NEWS[0]];
    for (const filters of [{}, { q: "검색결과없는문구123" }]) {
      const html = renderToStaticMarkup(<EditorialNewsIndex articles={listed} filters={filters} />);
      const jump = html.indexOf('href="#news-results"');
      const region = html.indexOf('aria-label="뉴스 지역 필터"');
      const target = html.indexOf('id="news-results"');
      expect(jump).toBeGreaterThan(-1);
      expect(region).toBeGreaterThan(jump);
      expect(target).toBeGreaterThan(region);
      expect(html.indexOf('role="status"')).toBeGreaterThan(target);
    }
    const thin = renderToStaticMarkup(<EditorialNewsIndex articles={[EDITORIAL_NEWS[0]]} />);
    expect(thin).not.toContain('aria-label="뉴스 지역 필터"');
    expect(thin).not.toContain("의료 (0)");
  });
  it("정정한 글은 정정 사유와 수정 시각을 표시하고 최초 발행일을 유지한다", async () => {
    state.published = true;
    const { EditorialNewsDetail } = await import("@/components/news/editorial-news-pages");
    const article = { ...EDITORIAL_NEWS[0], editorialCorrection: {
      correctedAt: "2026-10-07T02:00:00Z", summary: "행사 참여자 대상 후속 안내로 바로잡았습니다.",
    } };
    const html = renderToStaticMarkup(await EditorialNewsDetail({ article }));
    for (const value of ["원문 대조 정정", article.editorialCorrection.summary]) expect(html).toContain(value);
    for (const value of ['"dateModified":"2026-10-07T02:00:00Z"', '"datePublished":"2026-10-05T14:00:00Z"']) expect(html).toContain(value);
    expect(html).toContain('최초 발행일: 2026-10-05');
  });
  it("공개한 뉴스에만 자료사진과 이용 조건을 표시한다", async () => {
    const { EditorialNewsIndex } = await import("@/components/news/editorial-news-pages");
    expect(renderToStaticMarkup(<EditorialNewsIndex />)).not.toContain("jeongeup-market.webp");
    state.published = true;
    const html = renderToStaticMarkup(<EditorialNewsIndex />);
    for (const value of ['src="/images/news/jeongeup-market-480.webp"', "2011년 자료사진"]) expect(html).toContain(value);
    for (const value of ["Ulrich Lange", "https://creativecommons.org/licenses/by-sa/3.0/deed.ko"]) expect(html).toContain(value);
  });
  it("검색어와 선택 분야를 실제 목록에 적용한다", async () => {
    state.published = true;
    const html = renderToStaticMarkup(await newsPage({ searchParams: Promise.resolve({ q: "온누리", benefit: "금융", province: "nationwide" }) })).replace(/<!--.*?-->/g, "");
    for (const value of ["검색 결과 1건", 'value="온누리"']) expect(html).toContain(value);
    for (const value of ['value="금융"', 'value="nationwide"']) expect(html).toContain(value);
    expect(html).toContain(EDITORIAL_NEWS[0].title);
  });
  it("일치하지 않는 검색은 안내와 전체 보기만 제공한다", async () => {
    state.published = true;
    const html = renderToStaticMarkup(await newsPage({ searchParams: Promise.resolve({ q: "없는내용" }) }));
    expect(html).toContain("조건에 맞는 정책뉴스가 없습니다");
    expect(html).not.toContain(EDITORIAL_NEWS[0].title);
  });
  it("검색 제출 목록에는 승인된 상세만 포함한다", async () => {
    const { default: sitemap } = await import("@/app/sitemap");
    expect((await sitemap()).some(item => item.url.includes("/news"))).toBe(false);
    state.published = true;
    const items = await sitemap();
    expect(items.some(item => item.url.endsWith(`/news/${EDITORIAL_NEWS[0].slug}`))).toBe(true);
    // 이 검사에서는 모든 편집 초안을 승인된 것으로 흉내 내므로 세 편이 되면 목록도 포함된다.
    expect(items.some(item => item.url.endsWith("/news"))).toBe(EDITORIAL_NEWS.length >= 3);
  });
  it("승인 전 목록은 검수 안내만 보여준다", async () => {
    const html = renderToStaticMarkup(await newsPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("정책뉴스를 검수하고 있습니다");
    expect(html).not.toContain(EDITORIAL_NEWS[0].title);
  });
  it("미검수 상세는 본문과 광고를 숨기고 검색 등록을 차단한다", async () => {
    const { default: Page, generateMetadata } = await import("@/app/news/[slug]/page");
    const props = { params: Promise.resolve({ slug: EDITORIAL_NEWS[0].slug }) };
    expect((await generateMetadata(props)).robots).toEqual({ index: false, follow: true });
    expect(renderToStaticMarkup(await Page(props))).toContain("이 정책뉴스는 검수 중입니다");
  });
  it("승인된 목록과 상세에는 자체 안내와 공식 출처가 나온다", async () => {
    state.published = true;
    const { EditorialNewsIndex, EditorialNewsDetail, EditorialNewsCards, UnreviewedNewsNotice } = await import("@/components/news/editorial-news-pages");
    expect(renderToStaticMarkup(<EditorialNewsIndex />)).toContain(EDITORIAL_NEWS[0].title);
    // 보호: 최초 발행일 유지. 실패: 확인일을 카드 날짜로 사용. 이유: 상세 검사로는 목록 누락을 못 잡음. 별도 시험 구조: 없음.
    const card = renderToStaticMarkup(<EditorialNewsCards articles={[EDITORIAL_NEWS[0]]} />);
    expect(card).toContain('2026년 10월 5일');
    expect(card).not.toContain('2026년 10월 9일');
    const html = renderToStaticMarkup(await EditorialNewsDetail({ article: EDITORIAL_NEWS[0] }));
    expect(html).toContain(`"mainEntityOfPage":"https://www.keepioo.com/news/${EDITORIAL_NEWS[0].slug}"`);
    expect(card).not.toContain("공유하기");
    expect(renderToStaticMarkup(<UnreviewedNewsNotice />)).not.toContain("공유하기");
    expect(html.match(/>공유하기<\/button>/g)).toHaveLength(1);
    for (const value of ["키피오 발행·검수일", "할인 안내문을 붙이기 전에 확인할 순서"]) expect(html).toContain(value);
    for (const value of ["상권별 발표 혜택 비교", EDITORIAL_NEWS[0].sourceUrl.replaceAll("&", "&amp;")]) expect(html).toContain(value);
    expect(html).not.toContain("adsbygoogle");
    expect(html).toContain('"@type":"Article"');
  });
  it("승인된 상세의 검색 등록은 허용한다", async () => {
    state.published = true;
    const { generateMetadata } = await import("@/app/news/[slug]/page");
    const metadata = await generateMetadata({ params: Promise.resolve({ slug: EDITORIAL_NEWS[0].slug }) });
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.title).toContain(EDITORIAL_NEWS[0].title);
  });
});
// 광고 승인으로 원시 뉴스가 공개되는 회귀를 막습니다.
it.each([true, false])("광고 심사 상태 %s에서도 검색 검수 기준을 유지한다", async adsReview => {
  state.adsReview = adsReview;
  const list = await import("@/app/news/page");
  const detail = await import("@/app/news/[slug]/page");
  const keyword = await import("@/app/news/keyword/[keyword]/page");
  expect((await list.generateMetadata()).robots).toEqual({ index: false, follow: true });
  expect((await detail.generateMetadata({ params: Promise.resolve({ slug: "미검수" }) })).robots)
    .toEqual({ index: false, follow: true });
  expect((await keyword.generateMetadata({ params: Promise.resolve({ keyword: "청년" }), searchParams: Promise.resolve({}) })).robots)
    .toEqual({ index: false, follow: true });
  expect(renderToStaticMarkup(await list.default({ searchParams: Promise.resolve({}) })))
    .toContain("정책뉴스를 검수하고 있습니다");
  state.published = true;
  expect((await detail.generateMetadata({ params: Promise.resolve({ slug: EDITORIAL_NEWS[0].slug }) })).robots)
    .toEqual({ index: true, follow: true });
});
it("바로가기는 방문 기록을 만들지 않고 결과에 초점을 둔다", async () => {
  const { NewsResultsLink } = await import("@/components/news/news-results-link");
  const { createRoot } = await import("react-dom/client");
  const { act } = await import("react");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    await act(async () => root.render(<><NewsResultsLink /><div id="news-results" tabIndex={-1} /></>));
    const results = host.querySelector<HTMLElement>("#news-results")!;
    results.scrollIntoView = vi.fn();
    const tap = new MouseEvent("click", { bubbles: true, cancelable: true });
    host.querySelector("a")!.dispatchEvent(tap);
    expect(tap.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(results);
    expect(results.scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
const sendArticle = vi.hoisted(() => vi.fn());
vi.mock("@capacitor/share", () => ({ Share: { share: sendArticle } }));
it("기사 공유를 연속으로 눌러도 한 번만 열고 취소 후 다시 공유한다", async () => {
  const { act } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { EditorialNewsDetail } = await import("@/components/news/editorial-news-pages");
  const article = EDITORIAL_NEWS[0];
  const host = document.createElement("div");
  const root = createRoot(host);
  const previous = location.href;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true });
  history.replaceState({}, "", "/news/" + article.slug + "?from=private#detail");
  let cancel!: () => void;
  sendArticle.mockReturnValueOnce(new Promise((_, reject) => { cancel = () => reject(new Error("취소")); }));
  try {
    const detail = await EditorialNewsDetail({ article });
    await act(async () => root.render(detail));
    const button = Array.from(host.querySelectorAll("button")).find(b => b.textContent === "공유하기")!;
    await act(async () => { button.click(); await vi.waitFor(() => expect(sendArticle).toHaveBeenCalled()); });
    await act(async () => { button.click(); await vi.dynamicImportSettled(); });
    expect(sendArticle).toHaveBeenCalledTimes(1);
    expect(sendArticle).toHaveBeenCalledWith(expect.objectContaining({ url: "https://www.keepioo.com/news/" + article.slug }));
    await act(async () => cancel());
    await act(async () => { button.click(); await vi.dynamicImportSettled(); });
    await vi.waitFor(() => expect(sendArticle).toHaveBeenCalledTimes(2));
  } finally {
    act(() => root.unmount());
    history.replaceState({}, "", previous);
    vi.unstubAllGlobals();
  }
});
it("공유 주소를 복구해도 자동 작성 기사는 검색에 제출하지 않는다", async () => {
  const slug = "policy-brief-148973472", props = {params:Promise.resolve({slug})};
  const feed = await import("@/lib/news-publication/feed");
  const page = await import("@/app/news/[slug]/page");
  const article = {...EDITORIAL_NEWS[0], slug, automaticPublication:{checkedAt:"2026-12-14"}};
  const spy = vi.spyOn(feed,"loadPublishedNewsBySlug").mockResolvedValue(article as typeof EDITORIAL_NEWS[number]);
  try {
    expect((await page.generateMetadata(props)).robots).toEqual({index:false,follow:true});
    expect(renderToStaticMarkup(await page.default(props))).toContain("검수 중");
  } finally { spy.mockRestore(); }
});

it('신규 발행 근거 조회 실패 시 상세 본문을 노출하지 않는다', async () => {
  const slug = 'policy-brief-148999111';
  const { canShowNews } = await import('@/lib/news-publication/approved-list');
  const article = {...EDITORIAL_NEWS[0],slug,automaticPublication:{checkedAt:'2026-12-30',sourceHash:'검사'}};
  expect(await canShowNews(article,slug)).toBe(false);
});
