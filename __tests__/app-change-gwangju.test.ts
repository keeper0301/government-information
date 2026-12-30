import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/app-policy-updates/change/route";

const result = vi.fn();
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => ({
    from: () => ({
      select() { return this; },
      eq() { return this; },
      not() { return this; },
      maybeSingle: result,
    }),
  }),
}));

async function read(row: Record<string, string | null>) {
  result.mockResolvedValueOnce({ data: row });
  const response = await GET(new Request(
    "https://www.keepioo.com/api/app-policy-updates/change?path=/loan/12345678-1234-1234-1234-123456789abc",
  ));
  expect(response.status).toBe(200);
  return response.json();
}

const original = "최대 2000만원";
const north = "일반 최대 2,000만원 · 영세관광사업자·재창업 사업자 최대 3,000만원";
const source = "https://www.gjsinbo.or.kr/index/board/psd02?action=view&bbs_id=8&d=notification2&data_id=";

it.each([
  ["306", "2025 광산구 소상공인 상생 특례보증", "3852", "4.5%",
    "취급은행 확인 (첫 1년 이자 4.5% 지원)", original],
  ["307", "2025 남구 소상공인 특례보증", "3855", "4%",
    "취급은행 확인 (첫 1년 이자 연 4% 지원)", original],
  ["308", "2025 동구 소상공인 특례보증", "3854", "5.5%",
    "첫 1년 연 최대 5.5% (해당 기간 이자 전액 지원)", original],
  ["309", "2025 서구 영세 소상공인 특례보증", "3856", "중저신용 5% · 고신용 4%",
    "취급은행 확인 (첫 1년 이자 4~5% 지원)", original],
  ["310", "2025 북구 소상공인 디딤돌 특례보증", "3853", null,
    null, north],
] as const)("광주 %s의 안내 교정만 기존 알림과 동일하게 비교한다", async (
  source_id, title, notice, oldRate, interest_rate, loan_amount,
) => {
  const row = { source_id, title, source_code: "kinfa", source: "광주신용보증재단",
    source_url: source + notice, interest_rate, loan_amount };
  const before = await read({ ...row, loan_amount: original, interest_rate: oldRate });
  expect(await read(row)).toEqual(before);

  // 비슷한 상품이나 실제 조건 변경에 예외가 적용되면 안 된다.
  for (const change of [
    { source_id: "999" }, { title: title + " 추가" }, { source_code: "fsc" },
    { source: "다른 재단" }, { source_url: source + notice + "0" },
    { loan_amount: "최대 2100만원" }, { interest_rate: "연 3%" },
  ]) {
    expect((await read({ ...row, ...change })).amount).not.toBe(before.amount);
  }
  expect((await read({ ...row, target: "변경 대상" })).conditions).not.toBe(before.conditions);
  expect((await read({ ...row, apply_end: "2027-01-02" })).schedule).not.toBe(before.schedule);
});
