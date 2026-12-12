import { describe, expect, it, vi } from "vitest";
import { EDITORIAL_NEWS } from "@/lib/editorial-news-data";

vi.mock("@/lib/news-publication/feed", () => ({
  loadPublishedNewsBySlug: async (slug: string) => slug === "policy-brief-148977410"
    ? { ...EDITORIAL_NEWS[0], slug, automaticPublication: { checkedAt: "2026-12-11T00:00:00.000Z", sourceHash: "검사용" } }
    : undefined,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => { throw new Error("미검수 자료 조회 금지"); } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("미검수 자료 조회 금지"); } }));

describe("자동 발행 뉴스 검색 제외", () => {
  it("사람 검수 기록이 없는 자동 글은 noindex다", async () => {
    const { generateMetadata } = await import("@/app/news/[slug]/page");
    const metadata = await generateMetadata({ params: Promise.resolve({ slug: "policy-brief-148977410" }) });
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });
});
