import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import * as scheduled from "@/app/api/cleanup/route";
import * as expired from "@/app/api/cleanup-expired-programs/route";

const writes: string[] = [];
const authorize = vi.fn();
const notify = vi.fn();
const request = new NextRequest("https://example.org/api/cleanup");
let failNews = false;

// 만료된 정책에는 서버에서 알 수 없는 휴대폰 저장과 공유 주소도 있을 수 있다.
function from(table: string) {
  return {
    data: [{ id: table, title: "2020년 지원", apply_end: "2020-01-01" }],
    count: 0,
    error: table === "news_posts" && failNews ? { message: "뉴스 정리 오류" } : null,
    select() { return this; },
    range() { return this; },
    lt() { return this; },
    order() { return this; },
    limit() { return this; },
    in() { return this; },
    eq() { return this; },
    delete() { writes.push(table); return this; },
    update() { writes.push(table); return this; },
  };
}

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from }) }));
vi.mock("@/lib/cron-auth", () => ({ authorizeCronRequest: () => authorize() }));
vi.mock("@/lib/email", () => ({ notifyCronFailure: (...args: unknown[]) => notify(...args) }));

beforeEach(() => {
  writes.length = 0;
  failNews = false;
  authorize.mockReset();
  notify.mockClear();
});

it.each(["GET", "POST"] as const)("정기 정리 %s는 뉴스만 정리한다", async method => {
  const response = await scheduled[method](request);
  expect(response.status).toBe(200);
  expect(writes).toEqual(["news_posts"]);
  expect(await response.json()).toMatchObject({ welfare_deleted: 0, loans_deleted: 0, alarms_deleted: 0 });
});

it("만료 조회와 반복 실행 모두 저장·알림·공유 연결을 보존한다", async () => {
  expect(await (await expired.GET(request)).json()).toMatchObject({ mode: "dry_run", total: 2 });
  for (let i = 0; i < 2; i++) {
    const result = await (await expired.POST(request)).json();
    expect(writes).toEqual([]);
    expect(result).toMatchObject({
      welfare_deleted: 0, loan_deleted: 0, bookmarks_removed: 0,
      alarms_removed: 0, deliveries_removed: 0, blogs_nullified: 0,
    });
  }
});

it("인증 실패 시 네 경로 모두 정리하지 않는다", async () => {
  authorize.mockReturnValue(new NextResponse(null, { status: 401 }));
  for (const run of [scheduled.GET, scheduled.POST, expired.GET, expired.POST]) {
    expect((await run(request)).status).toBe(401);
  }
  expect(writes).toEqual([]);
});

it("뉴스 정리 오류는 계속 운영자에게 알린다", async () => {
  failNews = true;
  expect(await (await scheduled.GET(request)).json()).toMatchObject({ batch_errors: 1 });
  expect(notify).toHaveBeenCalledOnce();
});
