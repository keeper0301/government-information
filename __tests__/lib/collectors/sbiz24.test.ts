import { afterEach, expect, it, vi } from "vitest";
import collector from "@/lib/collectors/sbiz24";

const click = vi.hoisted(() => vi.fn());
const page = vi.hoisted(() => ({ goto: vi.fn(), waitForSelector: vi.fn(), content: vi.fn(),
  locator: vi.fn(() => ({ click, isChecked: async () => false })), waitForFunction: vi.fn(),
  url: () => "https://www.sbiz24.kr/#/pbanc", close: vi.fn() }));
vi.mock("playwright-core", () => ({ chromium: { launch: async () => ({
  newPage: async () => page, close: page.close }) } }));
vi.mock("@sparticuz/chromium", () => ({ default: { executablePath: async () => "", args: [] } }));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); page.waitForSelector.mockReset(); page.content.mockReset(); page.waitForFunction.mockReset(); });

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
  page.waitForFunction.mockResolvedValue({ jsonValue: async () => 5 });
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
  page.waitForSelector.mockRejectedValue(new Error("시간 초과"));
  await expect(collector.fetch({ lastFetchedAt: null }).next()).rejects.toThrow("시간 초과");
  expect(page.close).toHaveBeenCalledOnce();
});

function board(ids: number[]) {
  return `<table><tbody>${ids.map(id => `<tr><td class="c_rcrtTypeCd">소상공인</td>
    <td class="c_pbancNm"><a href="#/pbanc/${id}">${id === 862 ? "(2R 진출자 대상) 등록 공고" : "지원사업 " + id}</a></td>
    <td class="c_rcptPd">2026-01-01 00:00 ~ 2027-02-01 18:00</td>
    <td class="c_aplyPsbltySe">신청가능</td></tr>`).join("")}</tbody></table>`;
}

function prepare(total: number) {
  vi.useFakeTimers({ now: new Date("2026-12-29T09:00:00Z") });
  page.waitForFunction.mockResolvedValue({ jsonValue: async () => total });
}

async function collect() {
  const ids = [];
  for await (const item of collector.fetch({ lastFetchedAt: null })) ids.push(item.sourceId);
  return ids;
}

const first = [1,2,3,4,5,6,7,8,9,10];

it("둘째 쪽까지 확인하고 기존 진출자 전용 공고를 제외한다", async () => {
  prepare(12);
  page.content.mockResolvedValueOnce(board(first)).mockResolvedValue(board([571,862]));
  expect(await collect()).toEqual([...first.map(String), "571"]);
  expect(click).toHaveBeenCalledTimes(2);
});

it("일부만 읽힌 첫 화면은 한 번 다시 확인한다", async () => {
  prepare(3);
  page.content.mockResolvedValueOnce(board([1])).mockResolvedValue(board([1,2,3]));
  expect(await collect()).toEqual(["1","2","3"]);
  expect(page.goto).toHaveBeenCalledTimes(2);
});

it("둘째 쪽이 첫 쪽과 겹치면 일부만 저장하지 않는다", async () => {
  prepare(11);
  page.content.mockResolvedValueOnce(board(first)).mockResolvedValueOnce(board([1]))
    .mockResolvedValueOnce(board(first)).mockResolvedValueOnce(board([1]));
  await expect(collector.fetch({ lastFetchedAt:null }).next()).rejects.toThrow();
  expect(page.goto).toHaveBeenCalledTimes(2);
});

it("공식 목록이 실제 0건이면 반복하지 않는다", async () => {
  prepare(0);
  page.content.mockResolvedValue("<table></table>");
  expect(await collect()).toEqual([]);
  expect(page.goto).toHaveBeenCalledOnce();
});

it("해석할 수 없는 접수 기간을 정상 0건으로 넘기지 않는다", async () => {
  prepare(1);
  page.content.mockResolvedValue(board([1]).replace("2027-02-01","날짜 미상"));
  await expect(collect()).rejects.toThrow(/기간/);
});

it("공식 쪽 번호와 건수에 맞는 행이 모두 준비될 때까지 기다린다", async () => {
  prepare(3);
  const html = board([1,2,3]);
  page.content.mockResolvedValue(html);
  await collect();
  const [ready, options] = page.waitForFunction.mock.calls[0];
  const previous = Object.getOwnPropertyDescriptor(document.body, "innerText");
  function draw(ids: number[], text: string) {
    document.body.innerHTML = '<input id="aplySeYn" type="checkbox" checked>' + board(ids);
    document.querySelectorAll("tr").forEach((tr, i) => {
      tr.insertAdjacentHTML("afterbegin", `<td class="c_no">${3 - i}</td>`);
    });
    Object.defineProperty(document.body, "innerText", { value:text, configurable:true });
    return ready(options);
  }
  try {
    expect(draw([1,2], "현재 1 /1 총 3 건")).toBe(false);
    expect(draw([1,2,3], "현재 2 /2 총 3 건")).toBe(false);
    expect(draw([1,2,3], "현재 1 /1 총 3 건")).toBe("3");
    expect(draw([], "현재 1 /1 총 0 건")).toBe(false);
    expect(draw([], "현재 1 /1 총 0 건 검색 결과가 없습니다")).toBe("0");
  } finally {
    document.body.replaceChildren();
    if (previous) Object.defineProperty(document.body, "innerText", previous);
    else Reflect.deleteProperty(document.body, "innerText");
  }
});
