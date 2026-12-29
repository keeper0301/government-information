import { afterEach, expect, it, vi } from "vitest";
import collector from "@/lib/collectors/sbiz24";

const page = vi.hoisted(() => ({ goto: vi.fn(), waitForSelector: vi.fn(), content: vi.fn(),
  url: () => "https://www.sbiz24.kr/#/pbanc", close: vi.fn() }));
vi.mock("playwright-core", () => ({ chromium: { launch: async () => ({
  newPage: async () => page, close: page.close }) } }));
vi.mock("@sparticuz/chromium", () => ({ default: { executablePath: async () => "", args: [] } }));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("상시 제목보다 한국 시각과 마감 상태를 우선하고 기관 모집은 제외한다", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-29T09:00:00Z") });
  const row = (id: number, end: string, state = "신청가능", target = "소상공인") =>
    `<tr><td class="c_rcrtTypeCd">${target}</td><td class="c_pbancNm">
    <a href="#/pbanc/${id}" title="소상공인 교육 참여자 모집(상시) 상세보기">소상공인 교육…</a></td>
    <td class="c_bizPd.from">2026-12-01</td>
    <td class="c_rcptPd">2026-12-14 00:00 ~ 2026-12-29 ${end}</td>
    <td class="c_aplyPsbltySe">${state}</td></tr>`;
  const html = `<table><tbody>${row(1,"18:00")}${row(2,"19:00","신청마감")}
    ${row(3,"19:00","신청가능","수행기관")}${row(869,"18:01")}${row(869,"18:01")}</tbody></table>`;
  page.content.mockResolvedValue(html);
  vi.stubGlobal("fetch", async () => new Response(html));
  const rows = [];
  for await (const item of collector.fetch({ lastFetchedAt: null })) rows.push(item);
  expect(rows).toMatchObject([{ sourceId: "869", title: "소상공인 교육 참여자 모집(상시)",
    applyStart: "2026-12-14", applyEnd: "2026-12-29",
    sourceUrl: "https://www.sbiz24.kr/#/pbanc/869", description: expect.stringContaining("18:01") }]);
  expect(page.close).toHaveBeenCalledOnce();
});

it("화면 로딩 실패를 빈 결과로 숨기지 않고 브라우저를 닫는다", async () => {
  vi.stubGlobal("fetch", async () => new Response(""));
  page.waitForSelector.mockRejectedValueOnce(new Error("시간 초과"));
  await expect(collector.fetch({ lastFetchedAt: null }).next()).rejects.toThrow("시간 초과");
  expect(page.close).toHaveBeenCalledOnce();
});
