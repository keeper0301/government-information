import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/app-policy-updates/change/route";
const result = vi.fn();
const select = vi.fn();
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => ({
  from: () => ({
    select(fields: string) { select(fields); return this; },
    eq() {return this;}, not() {return this;}, is() {return this;}, maybeSingle: result,
  }),
}) }));
const request = (kind = "welfare") => GET(new Request("https://www.keepioo.com/api/app-policy-updates/change?path=/" +
  kind + "/12345678-1234-1234-1234-123456789abc"));

it("허용되지 않은 주소와 공개되지 않은 자료는 반환하지 않는다", async () => {
  expect((await request("admin")).status).toBe(400);
  expect(result).not.toHaveBeenCalled();
  result.mockResolvedValueOnce({data:null}).mockResolvedValueOnce({error:true});
  expect((await request()).status).toBe(404);
  expect((await request()).status).toBe(503);
});
it("공백은 무시하고 금액과 일정 및 조건을 따로 비교한다", async () => {
  result.mockResolvedValueOnce({data:{target:"서울 주민", benefits:"첫 금액"}})
    .mockResolvedValueOnce({data:{target:"서울  주민", benefits:"변경 금액"}})
    .mockResolvedValueOnce({data:{target:"다른 대상", apply_end:"2027-01-01", benefits:"변경 금액"}});
  const a = await (await request()).json();
  const b = await (await request()).json();
  const c = await (await request()).json();
  expect(a.conditions).toBe(b.conditions);
  expect(a.amount).not.toBe(b.amount);
  expect(b.amount).toBe(c.amount);
  expect(b.schedule).not.toBe(c.schedule);
  expect(b.conditions).not.toBe(c.conditions);
  expect(JSON.stringify(a)).not.toContain("서울");
});
it("시작일만 변경되면 마감일은 유지하고 미정인 날짜는 비워 둔다", async () => {
  for (const apply_start of ["2026-07-01", "2026-07-02"]) {
    result.mockResolvedValueOnce({data:{apply_start,apply_end:"2026-12-18"}});
    expect((await (await request("loan")).json()).deadline).toBe("2026-12-18");
  }
  result.mockResolvedValueOnce({data:{apply_end:null}});
  expect((await (await request()).json()).deadline).toBeNull();
});

it("대출은 금리와 한도를 조회하고 복지 전용 열을 제외한다", async () => {
  result.mockResolvedValueOnce({data:{interest_rate:"금리"}});
  expect((await request("loan")).status).toBe(200);
  expect(select.mock.lastCall?.[0]).toContain("loan_amount,interest_rate");
  expect(select.mock.lastCall?.[0]).not.toContain("selection_criteria");
});
