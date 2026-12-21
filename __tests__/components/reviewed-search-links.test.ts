import { afterEach, expect, it, vi } from "vitest";
import { ReviewedSearchLinks } from "@/components/reviewed-search-links";

const connect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createClient: connect }));

afterEach(() => {
  vi.unstubAllEnvs();
  connect.mockReset();
});

it("재심사 중에는 지역 요약 글을 가이드 목록에 붙이지 않는다", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "시험");
  await expect(ReviewedSearchLinks()).resolves.toBeNull();
  expect(connect).not.toHaveBeenCalled();
});
