import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/cron/failed-cron-retry/route";

const { admin, audit } = vi.hoisted(() => ({ admin: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: admin }));
vi.mock("@/lib/admin-actions", () => ({ logAdminAction: audit }));
vi.mock("@/lib/cron-auth", () => ({
  authorizeCronRequest: () => null,
  getCronAuthorizationHeader: () => "시험",
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const job = "collect[local-welfare] - 일부 소스 실패";
const transient = "지자체 복지 목록 응답 오류 503 (1쪽, 일시 장애 재시도 가능)";
async function run(reason: string, occurrences = 1, count = 0, lastError = reason) {
  const now = new Date().toISOString();
  const data = [
    { job_name: job, occurrences, last_seen_at: now, error_message: "local-welfare: " + reason },
    { job_name: "알 수 없는 작업", occurrences: 1, last_seen_at: now },
  ];
  let matches = true;
  let claimed = false;
  const query = {
    update: () => query,
    select: () => query,
    gte: () => query,
    lte: () => query,
    order: () => query,
    eq: (key: string, value: unknown) => {
      if (key === "last_collected_count") matches &&= count === value;
      if (key === "last_error") matches &&= lastError === value;
      return query;
    },
    limit: () => ({ data }),
    maybeSingle: () => {
      if (!matches || claimed) return { data: null };
      claimed = true;
      return { data: { source_code: "local-welfare" } };
    },
  };
  admin.mockReturnValue({ from: () => query });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response())
  );
  return (await POST(new Request("https://example.org"))).json();
}
it.each([
  "지자체 복지 목록 응답 오류 400 (1쪽, 포털 코드 10)",
  "일일 한도",
  "저장 실패",
  "인증 거절",
  transient.replace("1쪽", "2쪽"),
  transient.replace("일시 장애 재시도 가능", "포털 코드 없음"),
])("재시도 금지 %s", async (reason) => {
  expect((await run(reason)).retried).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
  expect(audit.mock.calls[0][0].details.retried).toBe(0);
});
it("최초 장애가 유지되고 저장 전이면 지자체만 다시 수집한다", async () => {
  expect((await run(transient)).retried).toBe(1);
  const again = await POST(new Request("https://example.org"));
  expect((await again.json()).retried).toBe(0);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(vi.mocked(fetch).mock.calls[0][0]).toBe("https://www.keepioo.com/api/collect?source=local-welfare");
});
it("반복 장애나 수집 기록 변경 후에는 중단한다", async () => {
  expect((await run(transient, 2)).retried).toBe(0);
  expect((await run(transient, 1, 1)).retried).toBe(0);
  expect((await run(transient, 1, 0, "완료")).retried).toBe(0);
});
