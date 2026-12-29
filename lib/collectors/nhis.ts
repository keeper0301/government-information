// ============================================================
// 국민건강보험공단 공지·지원안내 스크래핑
// ============================================================
// URL: https://www.nhis.or.kr — 공지사항·새소식 게시판
// 보조금24 API 에 이미 많은 건강보험 혜택 포함되어 있어 보조 수단
// ============================================================

import type { Collector } from "./index";
import { fetchWithTimeout } from "./index";
import {
  extractAgeTags,
  extractBenefitTags,
  extractHouseholdTags,
  extractOccupationTags,
} from "@/lib/tags/taxonomy";
import { isOutdatedByTitle, currentMinAllowedYear } from "@/lib/utils";
import * as cheerio from "cheerio";

const LIST = new URL("https://www.nhis.or.kr/nhis/together/wbhaea01000m01.do");

function isSupportRelated(title: string): boolean {
  return /지원|혜택|감면|환급|바우처|할인|면제|장기요양|건강검진|의료비|상한|급여|수혜|보조/.test(
    title,
  );
}

const collector: Collector = {
  sourceCode: "nhis",
  label: "국민건강보험공단 공지",
  enabled: () => true,

  async *fetch() {
    const minYear = currentMinAllowedYear();
    const seen = new Set<string>();
    const response = await fetchWithTimeout(LIST.href, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; keepio-bot/1.0; +https://www.keepioo.com)" },
    });
    if (!response.ok) throw new Error("건강보험공단 공지 조회 실패 " + response.status);
    const $ = cheerio.load(await response.text());
    const links = $("tbody tr a.a-link[href]");
    if (!links.length) throw new Error("건강보험공단 공지 목록을 찾지 못했습니다.");

    for (const link of links.toArray()) {
      const href = $(link).attr("href")!;
      if (!URL.canParse(href, LIST)) continue;
      const url = new URL(href, LIST);
      const sourceId = url.searchParams.get("articleNo");
      if (url.origin !== LIST.origin || url.pathname !== LIST.pathname ||
          url.searchParams.get("mode") !== "view" || !sourceId || !/^\d+$/.test(sourceId)) continue;
      const title = $(link).text().replace(/\s+/g, " ").trim().replace(/^\[공지\]\s*/, "");
      if (!isSupportRelated(title) || isOutdatedByTitle(title, minYear)) continue;
      if (/보험료율|지급예정일|서비스 중단|시스템 점검/.test(title) || seen.has(sourceId)) continue;
      seen.add(sourceId);

      // 제목에 적힌 시행일과 게시판 등록일을 분리합니다.
      const row = $(link).closest("tr");
      const rowText = row.text().replace(/\s+/g, " ").trim();
      const publishedAt = row.children("td").map((_, cell) => $(cell).text().trim()).get()
        .find(value => /^20\d\d[.-]\d\d[.-]\d\d$/.test(value))?.replaceAll(".", "-") ?? null;
      const detailUrl = LIST.href + "?mode=view&articleNo=" + sourceId;

      yield {
        sourceCode: "nhis",
        sourceId,
        table: "welfare",
        title,
        category: "의료",
        target: "건강보험 가입자",
        description: `국민건강보험공단 공지 - ${title}`,
        applyUrl: detailUrl,
        source: "국민건강보험공단",
        sourceUrl: detailUrl,
        publishedAt,
        regionTags: ["전국"],
        ageTags: extractAgeTags(title),
        occupationTags: extractOccupationTags(title),
        benefitTags: Array.from(
          new Set(["의료", ...extractBenefitTags(title)]),
        ),
        householdTags: extractHouseholdTags(title),
        rawPayload: { href, rowText: rowText.substring(0, 500) },
      };
    }
  },
};

export default collector;
