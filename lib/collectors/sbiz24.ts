// ============================================================
// 소상공인24 공고 스크래핑
// ============================================================
// URL: https://www.sbiz24.kr/ (소상공인시장진흥공단 통합 포털)
// 지원사업 게시판 스크래핑 — 공식 API 없음
// ============================================================

import type { Collector } from "./index";
import {
  extractAgeTags,
  extractBenefitTags,
  extractHouseholdTags,
  extractRegionTags,
} from "@/lib/tags/taxonomy";
import { isOutdatedByTitle, currentMinAllowedYear } from "@/lib/utils";
import * as cheerio from "cheerio";

const LIST = "https://www.sbiz24.kr/#/pbanc";
const SELECTOR = 'tbody tr .c_pbancNm a[href^="#/pbanc/"]';

// 신청 가능한 목록의 쪽 번호, 공고 수, 순번이 모두 일치할 때만 읽습니다.
async function readPages(page: import("playwright-core").Page, deadline: number) {
  const timeout = (limit: number) => {
    const remaining = deadline - Date.now();
    if (remaining < 1) throw new Error("소상공인24 조회 시간 초과");
    return Math.min(limit, remaining);
  };
  await page.goto(LIST, { waitUntil: "domcontentloaded", timeout: timeout(15000) });
  await page.waitForSelector(SELECTOR, { timeout: timeout(15000) });
  if (new URL(page.url()).origin !== new URL(LIST).origin) throw new Error("공고 주소 변경");
  if (!await page.locator("#aplySeYn").isChecked({ timeout: timeout(3000) })) {
    await page.locator('label[for="aplySeYn"]').click({ timeout: timeout(5000) });
  }
  const pages: cheerio.CheerioAPI[] = [];
  const ids = new Set<string>();
  let total: number | undefined;
  for (let number = 1; ; number++) {
    if (number > 1) {
      await page.locator('button[title="' + number + ' 페이지로 이동"]').click({ timeout: timeout(5000) });
    }
    const count = await page.waitForFunction(({ number, selector }) => {
      if (!document.querySelector<HTMLInputElement>("#aplySeYn")?.checked) return false;
      const text = document.body.innerText;
      const match = text.match(/현재\s*(\d+)\s*\/\s*(\d+)\s*총\s*([\d,]+)\s*건/);
      if (!match || Number(match[1]) !== number) return false;
      const total = Number(match[3].replaceAll(",", ""));
      const links = Array.from(document.querySelectorAll(selector));
      if (!total) return !links.length && /검색 결과가 없습니다|조회된 데이터가 없습니다|데이터가 없습니다/.test(text) ? "0" : false;
      if (Number(match[2]) !== Math.ceil(total / 10)) return false;
      const remaining = total - (number - 1) * 10;
      if (links.length !== Math.min(10, remaining)) return false;
      const ready = links.every((link, i) => {
        const row = link.closest("tr");
        return Number(row?.querySelector(".c_no")?.textContent?.trim()) === remaining - i &&
          row?.querySelector(".c_aplyPsbltySe")?.textContent?.trim() === "신청가능";
      });
      return ready ? String(total) : false;
    }, { number, selector: SELECTOR }, { timeout: timeout(9000) });
    const current = Number(await count.jsonValue());
    if (total !== undefined && total !== current) throw new Error("소상공인24 목록 변동");
    total = current;
    if (!total) return [];
    if (new URL(page.url()).origin !== new URL(LIST).origin) throw new Error("공고 주소 변경");
    const $ = cheerio.load(await page.content());
    const links = $(SELECTOR);
    if (links.length !== Math.min(10, total - (number - 1) * 10)) throw new Error("소상공인24 행 누락");
    const currentIds = new Set<string>();
    for (const link of links.toArray()) {
      const id = $(link).attr("href")?.match(/^#\/pbanc\/(\d+)$/)?.[1];
      if (!id || ids.has(id)) throw new Error("소상공인24 공고 번호 중복 또는 누락");
      currentIds.add(id);
    }
    // 한 쪽의 중복 행은 아래에서 한 번만 처리하고, 쪽 사이의 겹침은 다시 조회합니다.
    for (const id of currentIds) ids.add(id);
    pages.push($);
    if (number * 10 >= total) return pages;
  }
}

// 공고는 대기 화면이 끝난 뒤 그려지므로 실제 표를 기다립니다.
async function readList() {
  const { chromium } = await import("playwright-core");
  const server = process.platform === "win32" ? null : (await import("@sparticuz/chromium")).default;
  const options = server ? { executablePath: await server.executablePath(), args: server.args }
    : { channel: "chrome" };
  const browser = await chromium.launch({ ...options, headless: true, timeout: 15000 });
  try {
    const page = await browser.newPage();
    // 예약 요청의 90초 제한 안에서 한 번만 목록 전체를 다시 읽습니다.
    const deadline = Date.now() + 55000;
    try {
      return await readPages(page, deadline);
    } catch (error) {
      if (Date.now() >= deadline || (page.url() !== "about:blank" && new URL(page.url()).origin !== new URL(LIST).origin)) throw error;
      return await readPages(page, deadline);
    }
  } finally {
    await browser.close();
  }
}

const collector: Collector = {
  sourceCode: "sbiz24",
  label: "소상공인24 공고",
  enabled: () => true,

  async *fetch() {
    const minYear = currentMinAllowedYear();
    const seen = new Set<string>();
    for (const $ of await readList()) for (const link of $(SELECTOR).toArray()) {
      const row = $(link).closest("tr");
      const href = $(link).attr("href")!;
      const sourceId = href.match(/^#\/pbanc\/(\d+)$/)?.[1];
      if (!sourceId || seen.has(sourceId)) continue;
      const target = row.find(".c_rcrtTypeCd").text().trim();
      const state = row.find(".c_aplyPsbltySe").text().trim();
      const period = row.find(".c_rcptPd").text().trim();
      if (!target || !state || !period) throw new Error("소상공인24 접수 정보를 읽지 못했습니다.");
      if (state !== "신청가능" || !/^(소상공인|소공인|예비창업자)(\/(소상공인|소공인|예비창업자))*$/.test(target)) continue;
      // 사업 기간과 접수 기간은 다릅니다. 접수 시각은 한국 시간으로 비교합니다.
      const dates = period.match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d)\s*~\s*(\d{4}-\d\d-\d\d) (\d\d:\d\d)$/);
      if (!dates) throw new Error("소상공인24 접수 기간 형식 변경");
      const start = Date.parse(dates[1] + "T" + dates[2] + ":00+09:00");
      const end = Date.parse(dates[3] + "T" + dates[4] + ":00+09:00");
      if (!(start < end)) throw new Error("소상공인24 접수 기간 오류");
      if (!(start <= Date.now() && Date.now() < end)) continue;
      const title = ($(link).attr("title") || $(link).text()).trim().replace(/\s*상세보기$/, "");
      if (!title || isOutdatedByTitle(title, minYear) || /자격 확인$/.test(title)) continue;
      // 기선정자의 등록·전자협약은 신규 신청 공고가 아닙니다.
      if (/(진출자|선정자|선정기업)\s*대상.*(등록|전자협약)/.test(title)) continue;
      const detailUrl = new URL(href, LIST).href;
      const regions = extractRegionTags(title);
      const rowText = row.text().replace(/\s+/g, " ").trim();
      seen.add(sourceId);
      yield {
        sourceCode: "sbiz24",
        sourceId,
        table: "welfare",
        title,
        category: "소상공인",
        target,
        description: "신청 기간 " + period,
        applyStart: dates[1],
        applyEnd: dates[3],
        applyUrl: detailUrl,
        source: "소상공인시장진흥공단",
        sourceUrl: detailUrl,
        regionTags: regions.length ? regions : ["전국"],
        ageTags: extractAgeTags(title),
        occupationTags: ["소상공인", "자영업자"],
        benefitTags: extractBenefitTags(title),
        householdTags: extractHouseholdTags(title),
        rawPayload: { href, rowText: rowText.substring(0, 500) },
      };
    }
  },
};

export default collector;
