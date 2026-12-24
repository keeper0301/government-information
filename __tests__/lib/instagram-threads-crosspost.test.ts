import { afterEach, describe, expect, it, vi } from "vitest";
import { crosspostCardnewsToThreads, listConfiguredThreadsAccounts } from "@/lib/instagram/threads-crosspost";

const input = {
  title: "2026년 서울 청년 월세 지원 신청 안내",
  meta_description: "소득 조건을 충족한 청년에게 월 최대 20만원을 지원합니다.",
  category: "주거",
  tags: ["청년"],
  content: "자세한 내용은 https://www.bokjiro.go.kr/example 에서 확인하세요. 대상은 서울 거주 청년입니다.",
  detailUrl: "https://www.keepioo.com/blog/youth-rent",
};

afterEach(() => {
  delete process.env.THREADS_KEEPER_PUNCH_TOKEN;
  delete process.env.THREADS_KEEPER_PUNCH_USER_ID;
  delete process.env.THREADS_KEEPIOO_TOKEN;
  delete process.env.THREADS_KEEPIOO_USER_ID;
  vi.unstubAllGlobals();
});

describe("threads card news cross-post", () => {
  it("skips both accounts when dedicated env vars are unset", async () => {
    expect(listConfiguredThreadsAccounts()).toEqual([]);
    const results = await crosspostCardnewsToThreads(input);
    expect(results).toEqual([
      { account: "keeper.punch", ok: false, skipped: true, warning: "threads_credentials_unset" },
      { account: "keepioo_official", ok: false, skipped: true, warning: "threads_credentials_unset" },
    ]);
  });

  it("publishes only to accounts with tokens and keeps going after one failure", async () => {
    process.env.THREADS_KEEPER_PUNCH_TOKEN = "punch-token";
    process.env.THREADS_KEEPER_PUNCH_USER_ID = "punch-user";
    process.env.THREADS_KEEPIOO_TOKEN = "keepioo-token";
    process.env.THREADS_KEEPIOO_USER_ID = "keepioo-user";

    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("punch-user") && String(url).includes("/threads") && !String(url).includes("publish")) {
        return new Response(JSON.stringify({ error: "nope" }), { status: 500 });
      }
      if (String(url).includes("/threads_publish")) {
        return new Response(JSON.stringify({ id: "th-keepioo" }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: "creation-1" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await crosspostCardnewsToThreads(input);
    expect(results[0]).toMatchObject({ account: "keeper.punch", ok: false });
    expect(results[1]).toMatchObject({ account: "keepioo_official", ok: true, id: "th-keepioo" });
  });

  it("publishes the same card images as a Threads carousel when image URLs are present", async () => {
    process.env.THREADS_KEEPIOO_TOKEN = "keepioo-token";
    process.env.THREADS_KEEPIOO_USER_ID = "keepioo-user";

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes("fields=status")) {
        return new Response(JSON.stringify({ status: "FINISHED" }), { status: 200 });
      }
      if (String(url).includes("/threads_publish")) {
        return new Response(JSON.stringify({ id: "th-carousel" }), { status: 200 });
      }
      const body = String(init?.body ?? "");
      if (body.includes("media_type=CAROUSEL")) {
        return new Response(JSON.stringify({ id: "carousel-1" }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: `child-${fetchMock.mock.calls.length}` }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await crosspostCardnewsToThreads({
      ...input,
      imageUrls: [
        "https://www.keepioo.com/api/instagram-card/youth-rent/1",
        "https://www.keepioo.com/api/instagram-card/youth-rent/2",
      ],
    });
    expect(results[1]).toMatchObject({ account: "keepioo_official", ok: true, id: "th-carousel" });
    expect(fetchMock.mock.calls.some((call) => String(call[1]?.body ?? "").includes("media_type=CAROUSEL"))).toBe(true);
  });
});
