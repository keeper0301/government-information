// @vitest-environment node
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { HomeEditorialShell } from "@/components/home-editorial-shell";

const state = vi.hoisted(() => ({ review: true, profile: vi.fn(), local: vi.fn() }));
vi.mock("@/lib/adsense-review-mode", () => ({
  get ADSENSE_REVIEW_MODE() { return state.review; },
}));
vi.mock("@/lib/personalization/load-profile", () => ({ loadUserProfile: state.profile }));
vi.mock("@/components/home-local-recommend", () => ({ HomeLocalRecommend: state.local }));
vi.mock("@/components/home-policy-finder", () => ({ HomePolicyFinder: () => null }));
vi.mock("@/components/home-target-cards", () => ({ HomeTargetCards: () => null }));
vi.mock("@/lib/policy-guides", () => ({ getGuides: async () => [] }));
vi.mock("@/lib/editorial-news", () => ({ getPublishedNews: () => [] }));
vi.mock("@/components/news/editorial-news-pages", () => ({ EditorialNewsCards: () => null }));

// 회원 조회가 끝난 후의 결과까지 확인해야 빈 대기 화면을 정상으로 오판하지 않습니다.
vi.mock("@/components/region-map", () => ({ RegionMap: () => <section>지역별 지원 정보</section> }));
vi.mock("@/components/home-policy-lists", () => ({ HomePolicyLists: () => <section>최신 지원 정책</section> }));
async function renderHome() {
  const page = await HomeEditorialShell();
  return new Promise<string>((resolve, reject) => {
    const output = new PassThrough();
    let html = "";
    output.setEncoding("utf8");
    output.on("data", chunk => { html += chunk; });
    output.on("end", () => resolve(html));
    output.on("error", reject);
    const stream = renderToPipeableStream(page, {
      onAllReady() { stream.pipe(output); },
      onError: reject,
    });
  });
}

beforeEach(() => {
  state.review = true;
  state.profile.mockReset().mockResolvedValue({
    signals: { region: "전남", district: "순천시" }, userId: "비공개회원번호",
  });
  state.local.mockReset().mockResolvedValue(<section>순천시 지역 추천</section>);
});

it("심사 중 회원에게 지역 안내와 신청 가이드 사이에 추천을 한 번만 표시한다", async () => {
  const html = await renderHome();
  expect(html).toMatch(/local-notice-guide[\s\S]*순천시 지역 추천[\s\S]*first-guides/);
  expect(state.local).toHaveBeenCalledTimes(1);
  expect(state.local.mock.calls[0][0].signals).toMatchObject({ region: "전남", district: "순천시" });
  expect(html).not.toMatch(/비공개회원번호|adsbygoogle/);
});

it.each([null, { signals: { region: "서울" } }, { signals: { district: "중구" } }])(
  "비회원과 관할 미설정 회원에게는 기존 안내만 표시한다", async profile => {
    state.profile.mockResolvedValue(profile);
    const html = await renderHome();
    expect(html).toContain("local-notice-guide");
    expect(html).not.toContain("순천시 지역 추천");
    expect(state.local).not.toHaveBeenCalled();
  },
);

it("광고 설정이 바뀌어도 지도와 회원 추천이 한 번씩 나온다", async () => {
  state.review = false;
  const html = await renderHome();
  expect(html).toContain("순천시 지역 추천");
  expect(html).toContain("최신 지원 정책");
  expect(html.match(/지역별 지원 정보/g)).toHaveLength(1);
  expect(state.local).toHaveBeenCalledTimes(1);
});

it.each(["회원", "지역"])("%s 조회 장애가 있어도 공개 안내와 가이드를 유지한다", async kind => {
  const query = kind === "회원" ? state.profile : state.local;
  query.mockRejectedValue(new Error("일시 장애"));
  const html = await renderHome();
  expect(query).toHaveBeenCalledTimes(1);
  expect(html).toContain("first-guides");
  expect(html).not.toMatch(/순천시 지역 추천|일시 장애/);
});

it("추천이 비어 있으면 비회원 화면과 같은 안내를 제공한다", async () => {
  state.local.mockResolvedValue(null);
  const member = await renderHome();
  expect(state.local).toHaveBeenCalledTimes(1);
  state.profile.mockResolvedValue(null);
  expect(member).toBe(await renderHome());
});

it("다른 회원이나 비회원에게 앞선 추천을 넘기지 않는다", async () => {
  state.local.mockImplementation(async ({ signals }) => <section>{signals.district + " 전용 추천"}</section>);
  expect(await renderHome()).toContain("순천시 전용 추천");
  state.profile.mockResolvedValue({ signals: { region: "경기", district: "포천시" } });
  const next = await renderHome();
  expect(next).toContain("포천시 전용 추천");
  expect(next).not.toContain("순천시 전용 추천");
  state.profile.mockResolvedValue(null);
  expect(await renderHome()).not.toContain("전용 추천");
  expect(state.local).toHaveBeenCalledTimes(2);
});
