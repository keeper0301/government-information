// ============================================================
// 소상공인정책자금 (ols.semas.or.kr)
// ============================================================
// 소상공인시장진흥공단 정책자금 공지사항 스크래핑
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

const BASE = "https://ols.semas.or.kr";
type Notice = { sourceId: string; title: string; detailUrl: string; publishedAt: string | null };

// 구형 게시판이 반환되더라도 공단 내부의 공고 링크만 허용합니다.
function legacyNotices(html: string): Notice[] {
  const $ = cheerio.load(html);
  const notices: Notice[] = [];
  for (const link of $("ul.board-list li a[href], table tbody tr a[href]").toArray()) {
    const href = $(link).attr("href")!;
    if (!URL.canParse(href, BASE)) continue;
    const url = new URL(href, BASE);
    const sourceId = url.searchParams.get("seq");
    if (url.origin !== BASE || !sourceId || !/^\d+$/.test(sourceId)) continue;
    notices.push({ sourceId, title: $(link).text().trim(), detailUrl: url.href, publishedAt: null });
  }
  if (!notices.length) throw new Error("정책자금 게시판을 확인할 수 없습니다.");
  return notices;
}

function communicationError(error: unknown): never {
  if (error && typeof error === "object" && "name" in error && error.name === "TimeoutError") {
    throw new Error("정책자금 공고 응답 시간 초과");
  }
  throw new Error("정책자금 공고 통신 실패");
}

async function readBoard(type: "1" | "2"): Promise<Notice[]> {
  // 공단의 공개 목록 조회는 직접대출과 대리대출을 구분합니다.
  const response = await fetch(BASE + "/ols/man/SMAN051M/search.do", {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(12000),
    headers: {
      Referer: BASE + (type === "1" ? "/ols/man/SMAN055M/page.do" : "/ols/man/SMAN056M/page.do"),
      "X-Requested-With": "XMLHttpRequest",
    },
    body: new URLSearchParams({ bltwtrClcd: "", bltwtrTitNm: "", searchStd: "1", pageNo: "1", type }),
  }).catch(communicationError);
  // 다른 주소로 요청을 보내지 않고 공단에서 확인한 점검 안내만 구분한다.
  if (response.status === 302) {
    const location = response.headers.get("location");
    if (location === "/503.html" || location === BASE + "/503.html") {
      throw new Error("정책자금 공식 점검 안내");
    }
  }
  if (!response.ok) throw new Error("정책자금 공고 조회 실패 " + response.status);
  const text = await response.text().catch(communicationError);
  if (text.trimStart().startsWith("<")) return legacyNotices(text);
  const { result } = JSON.parse(text);
  if (!Array.isArray(result)) throw new Error("정책자금 목록 형식이 변경됐습니다.");
  return result.map(item => {
    const sourceId = String(item.bltwtrSeq);
    const board = String(item.bbsTypeCd).padStart(2, "0");
    if (!/^\d+$/.test(sourceId) || !/^\d{2}$/.test(board) || typeof item.bltwtrTitNm !== "string")
      throw new Error("정책자금 공고 번호 또는 제목을 확인할 수 없습니다.");
    return {
      sourceId, title: item.bltwtrTitNm.trim(),
      detailUrl: BASE + "/ols/man/SMAN052M/page.do?bltwtrSeq=" + sourceId + "&bbsTypeCd=" + board,
      publishedAt: /^20\d\d-\d\d-\d\d$/.test(item.frstRegDt) ? item.frstRegDt : null,
    };
  });
}

// 제목 맨 앞의 모집 월·분기만 판정하며 본문 속 피해 발생일 등은 사용하지 않습니다.
function pastPeriod(title: string, currentMonth: string) {
  const period = title.match(/^(20\d\d)년도?\s*(?:(1[0-2]|0?[1-9])월|([1-4])분기)\s+/);
  if (!period || !/신청|접수/.test(title)) return false;
  const lastMonth = period[2] || String(Number(period[3]) * 3);
  return period[1] + "-" + lastMonth.padStart(2, "0") < currentMonth;
}

const collector: Collector = {
  sourceCode: "semas-policy-fund",
  label: "소상공인정책자금",
  enabled: () => true,

  async *fetch() {
    const minYear = currentMinAllowedYear();
    const seen = new Set<string>();
    const notices = [...await readBoard("1"), ...await readBoard("2")];
    const month = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7);
    const revisedYears = new Set<string>();
    // 고정 공고가 위에 있어도 등록일이 더 최근인 같은 해의 수정본을 선택합니다.
    notices.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
    for (const { sourceId, title, detailUrl, publishedAt } of notices) {
      if (seen.has(sourceId) || isOutdatedByTitle(title, minYear)) continue;
      if (!/대출|자금|융자/.test(title) || !/신청|접수|공고|상환|만기연장/.test(title)) continue;
      if (/로그인|신청서식|인증서|신고 포상|접수 종료|신청 마감/.test(title)) continue;
      if (pastPeriod(title, month)) continue;
      const planYear = title.match(/^(20\d\d)년도?\s+소상공인 정책자금 융자계획 공고\(수정\)$/)?.[1];
      if (planYear && publishedAt) {
        if (revisedYears.has(planYear)) continue;
        revisedYears.add(planYear);
      }
      seen.add(sourceId);
      const regions = extractRegionTags(title);
      yield {
        sourceCode: "semas-policy-fund",
        sourceId,
        table: "loan",
        title,
        category: "정책자금",
        target: "소상공인",
        description: `소상공인 정책자금 공고 - ${title}`,
        applyUrl: detailUrl,
        source: "소상공인시장진흥공단",
        sourceUrl: detailUrl,
        publishedAt,
        regionTags: regions.length ? regions : ["전국"],
        ageTags: extractAgeTags(title),
        occupationTags: ["소상공인", "자영업자"],
        benefitTags: ["금융", "창업"].concat(extractBenefitTags(title)),
        householdTags: extractHouseholdTags(title),
        rawPayload: { href: detailUrl, rowText: title },
      };
    }
  },
};

export default collector;
