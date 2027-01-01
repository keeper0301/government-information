import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RegionMap } from "@/components/region-map";

vi.mock("@/lib/home-stats", () => ({
  getWelfareRegionCounts: async () => empty.value ? {} : ({ 서울: 887, 경기: 1600, 전남광주통합특별시: 1133, 전북: 1024, 경남: 1180, 부산: 784, 제주: 369, 전국: 2347 }),
}));

const empty = vi.hoisted(() => ({ value: false }));
describe("지도에서 지역 정책 열기", () => {
  it("광고 심사 중에도 모든 지역과 전국 버튼이 정확한 목록을 연다", async () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(await RegionMap()), "text/html");
    const links = Array.from(doc.querySelectorAll("a[href*='region=']"));
    expect(links).toHaveLength(17);
    for (const link of links) {
      const url = new URL(link.getAttribute("href")!, "https://www.keepioo.com");
      expect(url.pathname).toBe("/welfare");
      expect(link.getAttribute("aria-label")).toContain(url.searchParams.get("region"));
      expect(link.className).toContain("justify-center");
    }
    expect(doc.body.textContent).toContain("887");
    expect(doc.querySelector('a[aria-label="경기 정책정보 보기"]')?.textContent).toContain("1,600");
    expect(doc.querySelector('a[aria-label="전남광주통합특별시 정책정보 보기"]')?.textContent).toContain("1,133");
  });
  it("조회 실패 때도 링크가 남고 0건으로 오인하지 않는다", async () => {
    empty.value = true;
    const html = renderToStaticMarkup(await RegionMap());
    expect(html).toContain("건수 확인 중");
    expect(html).toContain("/welfare?region=");
    expect(html).not.toContain(">0<");
  });
});
