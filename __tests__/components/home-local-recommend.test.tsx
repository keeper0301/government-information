import { createClient } from "@supabase/supabase-js";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HomeLocalRecommend } from "@/components/home-local-recommend";

const send = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: () => db }));
const db = createClient("https://local.invalid", "test", {
  auth: { persistSession: false }, global: { fetch: send },
});

function policy(id: string, region: string | null, district = "중구") {
  return { id, title: id, region, district, apply_end: null, source_code: "local-welfare" };
}

function respond(welfare: object[], loans: object[] = []) {
  send.mockImplementation(async (url: string) => {
    const request = new URL(url);
    const rows = request.pathname.endsWith("loan_programs") ? loans : welfare;
    const limit = Number(request.searchParams.get("limit") ?? rows.length);
    return new Response(JSON.stringify(rows.slice(0, limit)), {
      headers: { "Content-Range": rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0" },
    });
  });
}

async function render(region = "서울", district = "중구") {
  return renderToStaticMarkup(await HomeLocalRecommend({ signals: { region, district } as never }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-04-01T00:00:00+09:00"));
  send.mockReset();
});
afterEach(() => vi.useRealTimers());

it("서울 중구의 두 종류 카드와 건수를 같은 자료로 계산하고 기존 주소를 유지한다", async () => {
  respond([policy("부산공고", "부산광역시 중구"), policy("서울공고", "서울특별시 중구"),
    policy("불명", null), policy("다른구", "서울시 강남구", "강남구")],
    [policy("울산상품", "울산광역시 중구"), policy("서울상품", "서울 중구")]);
  const html = await render();
  expect(html).not.toMatch(/부산공고|울산상품|불명|다른구/);
  expect(html).toContain("2건");
  expect(html).toContain("/welfare/서울공고");
  expect(html).toContain("/loan/서울상품");
  expect(send).toHaveBeenCalledTimes(2);
});

it("경남 고성군과 강원 고성군을 구별하고 여섯 번째 이후 후보까지 센다", async () => {
  respond([...Array.from({ length: 5 }, (_, i) => policy("강원" + i, "강원특별자치도 고성군", "고성군")),
    ...Array.from({ length: 6 }, (_, i) => policy("경남공고" + i, "경상남도 고성군청", "고성군"))]);
  const html = await render("경남", "고성군");
  expect(html).not.toContain("강원");
  expect(html).toContain("6건");
  expect(html.match(/href="\/welfare\//g)).toHaveLength(5);
});

it("두 조회 모두 비공개·중복·이전 자료를 제외하고 대출은 과거 상품도 제외한다", async () => {
  respond([], []);
  await render();
  for (const [url] of send.mock.calls) {
    const p = new URL(url).searchParams;
    expect(p.get("district")).toBe("eq.중구");
    expect(p.get("duplicate_of_id")).toBe("is.null");
    expect(p.get("is_hidden")).toBe("not.is.true");
    expect(p.get("source_code")).toContain("legacy");
    if (url.includes("loan_programs")) expect(p.get("title")).toBe("not.like.[과거 상품]%");
    else expect(p.get("source_code")).toContain("youth-v1");
  }
});

it("광주광역시에 경기도 광주시와 관할 불명 공고를 섞지 않는다", async () => {
  respond([policy("오연결", "경기도 광주시", "북구"), policy("불명", "전국", "북구")]);
  expect(await render("광주", "북구")).toBe("");
});

it("포천시 첫 마감 이후에는 검증된 다음 접수를 안내한다", async () => {
  respond([{ ...policy("f8a186dc-6972-4dd8-bfe6-b6d3f2567acb", "경기도 포천시청", "포천시"),
    source_code: "press_l2_confirm", source_id: "e460ed21-ec3d-423d-bbdf-5b0335542e24",
    source_url: "https://www.pocheon.go.kr/www/selectBbsNttView.do?bbsNo=5014&nttNo=807649&key=3731&pageUnit=10&pageIndex=1",
    apply_start: "2027-03-01", apply_end: "2027-03-31" }]);
  expect(await render("경기", "포천시")).toContain("다음 접수 · 2027-06-01 ~ 2027-06-30");
  const welfare = send.mock.calls.find(([url]) => url.includes("welfare_programs"));
  expect(welfare).toBeDefined();
  const query = new URL(welfare![0]).searchParams;
  expect(query.get("or")).toContain("807649");
  expect(query.get("select")).toContain("source_url");
});

it("관할을 설정하지 않으면 조회하지 않는다", async () => {
  expect(await render("서울", "")).toBe("");
  expect(send).not.toHaveBeenCalled();
});

it("한쪽이 잘린 경우 일부 자료를 전체 건수처럼 표시하지 않는다", async () => {
  respond([policy("서울", "서울특별시 중구")], [policy("서울대출", "서울특별시 중구")]);
  send.mockImplementationOnce(async () => new Response(
    JSON.stringify([policy("일부만 도착", "서울특별시 중구")]),
    { headers: { "Content-Range": "0-0/10" } },
  ));
  expect(await render()).toBe("");
});

it("한쪽 조회가 실패하면 남은 한쪽의 건수를 전체로 표시하지 않는다", async () => {
  respond([policy("서울", "서울특별시 중구")], [policy("서울대출", "서울특별시 중구")]);
  send.mockImplementationOnce(async () => new Response("{}", { status: 400 }));
  expect(await render()).toBe("");
});

it("광주·전남 통합 권역에서 전남 순천시를 유지한다", async () => {
  respond([policy("순천지원", "전라남도 순천시", "순천시")]);
  expect(await render("광주·전남", "순천시")).toContain("순천지원");
});
