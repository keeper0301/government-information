import { afterEach, expect, it, vi } from "vitest";
import { ReviewedSearchLinks } from "@/components/reviewed-search-links";

const connect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createClient: connect }));

afterEach(() => {
  vi.unstubAllEnvs();
  connect.mockReset();
});

it("로컬에 연결 설정이 없으면 관련 글만 생략한다", async () => {
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  await expect(ReviewedSearchLinks()).resolves.toBeNull();
  expect(connect).not.toHaveBeenCalled();
});

it("운영 환경의 설정 누락은 감추지 않는다", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  await expect(ReviewedSearchLinks()).rejects.toThrow(/NEXT_PUBLIC_SUPABASE_ANON_KEY/);
});

it("연결 정보가 있어도 조회 실패를 빈 목록으로 취급하지 않는다", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "시험");
  const query = {
    select: () => query, in: () => query,
    not: () => ({ error: true, data: null }),
  };
  connect.mockResolvedValue({ from: () => query });
  await expect(ReviewedSearchLinks()).rejects.toThrow("검수된 정책 안내를 읽지 못했습니다.");
});
