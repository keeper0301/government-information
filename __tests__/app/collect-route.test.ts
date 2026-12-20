// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/collect/route";

const { run, notify, audit } = vi.hoisted(() => ({
  run: vi.fn(), notify: vi.fn(), audit: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/email", () => ({ notifyCronFailure: notify }));
vi.mock("@/lib/ops/audit-cron-run", () => ({ auditCronRun: audit }));
vi.mock("@/lib/cron-auth", () => ({ authorizeCronRequest: () => null }));
vi.mock("@/lib/collectors", () => ({
  getAllCollectors: () => [{ sourceCode: "local-welfare" }, { sourceCode: "bizinfo" }],
  runOneCollector: run,
}));

const result = { sourceCode: "local-welfare", collected: 0, skipped: 0, errors: 0, elapsedMs: 2455 };
const request = (source = "local-welfare") => new NextRequest("https://example.org/api/collect?source=" + source);
beforeEach(() => vi.resetAllMocks());

it("첫 페이지 거절 시 항목 오류가 0이어도 실패로 응답한다", async () => {
  run.mockResolvedValue({ ...result, error: "지자체 복지 목록 응답 오류 400" });
  const res = await GET(request());
  expect(res.status).toBe(422);
  expect((await res.json()).sources["local-welfare"].error).toContain("400");
  expect(notify).toHaveBeenCalledOnce();
  expect(audit).toHaveBeenCalledWith("collect_run", expect.objectContaining({ failed_count: 1 }));
});

it("일부 저장 실패는 성공한 건수를 보존하고 나머지 수집처도 확인한다", async () => {
  run.mockResolvedValueOnce({ ...result, collected: 4, errors: 1 })
    .mockResolvedValueOnce({ ...result, sourceCode: "bizinfo", collected: 5 });
  const res = await POST(request("local-welfare,bizinfo"));
  expect(res.status).toBe(422);
  expect((await res.json()).total).toBe(9);
  expect(notify).toHaveBeenCalledOnce();
});

it("존재하지 않는 수집처를 성공으로 기록하지 않는다", async () => {
  expect((await GET(request("missing"))).status).toBe(400);
  expect(run).not.toHaveBeenCalled();
});

it("설정이 빠진 단독 예약은 실패한다", async () => {
  run.mockResolvedValue({ ...result, error: "disabled (env var 누락)" });
  expect((await GET(request())).status).toBe(422);
});

it("정상 0건과 검수 보류는 오류가 아니다", async () => {
  run.mockResolvedValue({ ...result, skipped: 3 });
  expect((await GET(request())).status).toBe(200);
  expect(notify).not.toHaveBeenCalled();
});

it.each([GET, POST])("빈 수집처를 전체 실행으로 확대하지 않는다", async handler => {
  expect((await handler(request(""))).status).toBe(400);
  expect(run).not.toHaveBeenCalled();
});

it("전체 조회는 설정되지 않은 선택 수집처를 건너뛸 수 있다", async () => {
  run.mockResolvedValueOnce(result).mockResolvedValueOnce({ ...result, error: "disabled (env var 누락)" });
  expect((await GET(new NextRequest("https://example.org/api/collect"))).status).toBe(200);
});
