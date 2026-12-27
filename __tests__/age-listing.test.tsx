import { createClient } from "@supabase/supabase-js";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import WelfarePage from "@/app/welfare/age/[age]/page";
import LoanPage from "@/app/loan/age/[age]/page";
import sitemap from "@/app/sitemap";

const state = vi.hoisted(() => ({ send: vi.fn(), configured: true }));
vi.mock("@/lib/supabase/env", () => ({ hasSupabaseAnonEnv: () => state.configured }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => db }));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => db }));
vi.mock("@/lib/search-sitemap", () => ({ loadReviewedSearchPages: async () => [] }));
vi.mock("@/lib/policy-guides", () => ({ getGuides: async () => [] }));
vi.mock("@/lib/editorial-news", () => ({ getPublishedNews: () => [] }));

const db = createClient("https://age.invalid", "test", {
  auth: { persistSession: false }, global: { fetch: state.send },
});
function rows(count: number) {
  return new Response(JSON.stringify(Array.from({ length: count }, (_, i) => ({
    id: "item-" + i, title: "지원 안내 " + i, apply_end: null, source: "포천시",
  }))), { headers: { "Content-Range": count ? `0-${count - 1}/${count}` : "*/0" } });
}
beforeEach(() => {
  state.configured = true;
  state.send.mockReset().mockImplementation(async (url: string) => {
    const p = new URL(url).searchParams;
    if (p.toString().includes("age_target_")) return new Response('{"code":"42703"}', { status: 400 });
    return rows(1);
  });
});

for (const [name, page] of [["복지", WelfarePage], ["대출", LoanPage]] as const) {
  const render = async (age: string) => renderToStaticMarkup(await page({ params: Promise.resolve({ age }) }));
  it.each(["youth", "student", "middle", "senior", "parent"])(name + " %s 실제 조회 조건과 표시를 검증한다", async age => {
    const html = await render(age);
    expect(html).toContain("지원 안내 0");
    expect(html).not.toContain("19~34세");
    const p = new URL(state.send.mock.calls[0][0]).searchParams;
    expect(p.get("duplicate_of_id")).toBe("is.null");
    expect(p.get("is_hidden")).toBe("not.is.true");
    expect(p.get("source_code")).toContain("legacy");
    if (name === "대출") expect(p.get("title")).toContain("[과거 상품]");
    expect(p.get("or")).toContain("apply_end.gte.");
    expect(p.getAll("or").join()).toContain("target.ilike.");
    if (age === "parent") {
      const tags = p.get("household_target_tags");
      expect(tags).toMatch(/^ov\./);
      for (const tag of ["다자녀", "한부모", "multi_child", "single_parent"]) expect(tags).toContain(tag);
    } else {
      const tag = { youth: "청년", middle: "중장년", senior: "노년", student: "학생" }[age];
      expect(p.get("age_tags")).toBe("cs.{" + tag + "}");
    }
  });
  it(name + " 조회 실패를 정상 빈 목록으로 저장하지 않는다", async () => {
    state.send.mockResolvedValueOnce(new Response("{}", { status: 400 }));
    await expect(render("parent")).rejects.toThrow("조회");
    state.send.mockResolvedValueOnce(rows(0));
    expect(await render("parent")).toContain("0건");
    state.configured = false;
    expect(await render("parent")).not.toContain("0건");
  });
}

it("검수 모드에서 다섯 건 이상인 연령 목록만 추가하고 자료 오류는 전파한다", async () => {
  state.send.mockImplementation(async (url: string) => rows(new URL(url).searchParams.get("age_tags") === "cs.{청년}" ? 5 : 4));
  const urls = (await sitemap()).map(item => new URL(item.url).pathname);
  expect(urls.filter(path => path.includes("/age/")).sort()).toEqual(["/loan/age/youth", "/welfare/age/youth"]);
  expect(urls).not.toContain("/welfare");
  state.send.mockResolvedValueOnce(new Response("{}", { status: 400 }));
  await expect(sitemap()).rejects.toThrow("조회");
});
