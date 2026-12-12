import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RegionMap } from "@/components/region-map";

vi.mock("@/lib/home-stats", () => ({
  getWelfareRegionCounts: async () => ({ 서울: 887, 전북: 1024, 경남: 1180, 부산: 784, 제주: 369, 전국: 2347 }),
}));

describe("지도에서 지역 현황 보기", () => {
  it("심사 모드에서는 지역 수를 보여 주되 대량 공고 목록으로 이동하지 않는다", async () => {
    const document = new DOMParser().parseFromString(renderToStaticMarkup(await RegionMap()), "text/html");
    const regions = Array.from(document.querySelectorAll('[aria-label$="지원 정보"]'));
    expect(regions).toHaveLength(17);
    expect(regions.some((node) => node.tagName === "A")).toBe(false);
    expect(document.body.textContent).toContain("서울");
    expect(document.body.textContent).toContain("887");
    expect(document.querySelector('a[href*="/welfare"]')).toBeNull();
  });
});
