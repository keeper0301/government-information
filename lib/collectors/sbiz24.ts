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

// 공고는 대기 화면이 끝난 뒤 그려지므로 실제 표를 기다립니다.
async function readList() {
  const { chromium } = await import("playwright-core");
  const server = process.platform === "win32" ? null : (await import("@sparticuz/chromium")).default;
  const options = server ? { executablePath: await server.executablePath(), args: server.args }
    : { channel: "chrome" };
  const browser = await chromium.launch({ ...options, headless: true, timeout: 15000 });
  try {
    const page = await browser.newPage();
    await page.goto(LIST, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForSelector(SELECTOR, { timeout: 25000 });
    if (new URL(page.url()).origin !== new URL(LIST).origin) throw new Error("공고 주소 변경");
    return await page.content();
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
    const $ = cheerio.load(await readList());
    const links = $(SELECTOR);
    if (!links.length) throw new Error("소상공인24 공고 목록을 찾지 못했습니다.");
    for (const link of links.toArray()) {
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
      if (!dates) continue;
      const start = Date.parse(dates[1] + "T" + dates[2] + ":00+09:00");
      const end = Date.parse(dates[3] + "T" + dates[4] + ":00+09:00");
      if (!(start <= Date.now() && Date.now() < end)) continue;
      const title = ($(link).attr("title") || $(link).text()).trim().replace(/\s*상세보기$/, "");
      if (!title || isOutdatedByTitle(title, minYear) || /자격 확인$/.test(title)) continue;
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
