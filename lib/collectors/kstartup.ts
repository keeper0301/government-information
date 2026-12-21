// ============================================================
// 창업진흥원 K-Startup 사업공고 API
// ============================================================
// 창업진흥원 지원사업 공고 조회 02 버전
// data.go.kr 통합키 사용 (DATA_GO_KR_API_KEY)
// 모든 수집 항목은 창업 카테고리 → benefit_tags = ['창업']
// ============================================================

import type { Collector } from "./index";
import { portalPage } from "./index";
import { inferRegionFromTitle } from "@/lib/regions";
import {
  extractAgeTags,
  extractBenefitTags,
  extractHouseholdTags,
  extractOccupationTags,
  extractRegionTags,
} from "@/lib/tags/taxonomy";
import { isOutdatedByTitle, currentMinAllowedYear } from "@/lib/utils";

const API_URL =
  "https://apis.data.go.kr/B552735/kisedKstartupService02/getAnnouncementInformation02";
const KEY = process.env.DATA_GO_KR_API_KEY || "";
const PER_PAGE = 100;
const MAX_PAGES = 20;

// XML 한 블록에서 특정 태그 추출 + CDATA/HTML 엔티티/잔존 태그 정리
// 단위 테스트에서 직접 호출하기 위해 export. 컬렉터 내부에서만 쓰여 외부 영향 없음.
export function parseXmlTag(block: string, tag: string): string | null {
  const m = block.match(new RegExp(`<col name="${tag}">([\\s\\S]*?)</col>`))
    || block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  if (!m) return null;
  return m[1]
    .replace(/<!\[CDATA\[/g, "")
    .replace(/\]\]>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#xD;&#xA;|&#x[AD];/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .trim();
}

// 다양한 날짜 표기 ("YYYY-MM-DD", "YYYY.MM.DD", "YYYYMMDD") → ISO YYYY-MM-DD
// 단위 테스트에서 직접 호출하기 위해 export.
export function fmtDate(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.match(/(\d{4})[-.]?(\d{2})[-.]?(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const collector: Collector = {
  sourceCode: "kstartup",
  label: "K-Startup 사업공고",
  enabled: () => !!KEY,

  async *fetch({ lastFetchedAt }) {
    const minYear = currentMinAllowedYear();
    const seen = new Set<string>();

    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = new URL(API_URL);
      url.searchParams.set("serviceKey", KEY);
      url.searchParams.set("page", String(page));
      url.searchParams.set("perPage", String(PER_PAGE));
      url.searchParams.set("returnType", "xml");
      url.searchParams.set("cond[rcrt_prgs_yn::EQ]", "Y");
      const xml = (await portalPage(url.toString(), page)).xml();

      const regex = /<item>([\s\S]*?)<\/item>/g;
      const items: RegExpExecArray[] = [];
      let m;
      while ((m = regex.exec(xml)) !== null) items.push(m);
      const count = parseXmlTag(xml, "currentCount");
      // 전체 보관 건수가 아니라 모집 중 조건에 맞는 건수로 끝을 판단한다.
      const matches = parseXmlTag(xml, "matchCount");
      const remaining = matches === null ? null : Number(matches) - seen.size;
      if ((count !== null && Number(count) !== items.length)
        || (remaining !== null && Math.min(PER_PAGE, remaining) !== items.length)) {
        throw new Error(`창업공고 응답 건수 불일치 (${page}쪽)`);
      }
      if (items.length === 0) break;

      for (const match of items) {
        const b = match[1];
        // 공고번호는 문자열로 유지한다. 같은 제목의 다른 회차가 합쳐지지 않도록 한다.
        const field = (name: string, oldName: string) => parseXmlTag(b, name) || parseXmlTag(b, oldName);
        const sourceId = field("pbanc_sn", "pbancSn");
        const title = field("biz_pbanc_nm", "bizPbancNm");
        if (!sourceId || !title) throw new Error(`창업공고 공고번호 또는 제목 누락 (${page}쪽)`);
        if (seen.has(sourceId)) throw new Error(`창업공고 번호 중복 (${page}쪽)`);
        seen.add(sourceId);

        if (isOutdatedByTitle(title, minYear)) continue;

        // 접수 시작일은 게시일이 아니다. 게시일이 없으면 모집 중인 공고를 다시 확인한다.
        const publishedAt = fmtDate(field("reg_dt", "regDt"));
        if (lastFetchedAt && publishedAt && new Date(publishedAt) < lastFetchedAt) continue;

        const region = field("supt_regin", "supportRegion") || inferRegionFromTitle(title) || "전국";
        const summary = field("pbanc_ctnt", "pbancCtnt") || parseXmlTag(b, "support_ctnt");
        const target = field("aply_trgt_ctnt", "aplyTrgtCtnt") || field("aply_trgt", "aplyTrgt");
        const applyUrl = field("detl_pg_url", "detlPgUrl") || parseXmlTag(b, "biz_gdnc_url");

        const textBlob = [title, summary, target, region].filter(Boolean).join(" ");

        const regionTags = extractRegionTags(region);
        if (regionTags.length === 0) regionTags.push("전국");

        yield {
          sourceCode: "kstartup",
          sourceId,
          table: "welfare",
          title,
          category: "창업",
          target: target || "창업자",
          description: summary || null,
          applyUrl,
          benefits: parseXmlTag(b, "support_ctnt"),
          applyStart: fmtDate(field("pbanc_rcpt_bgng_dt", "pbancRcptBgngDt")),
          applyEnd: fmtDate(field("pbanc_rcpt_end_dt", "pbancRcptEndDt")),
          source: field("pbanc_ntrp_nm", "pbancNtrpNm") || "창업진흥원",
          sourceUrl: applyUrl,
          region,
          publishedAt,
          regionTags,
          ageTags: extractAgeTags(textBlob),
          occupationTags: Array.from(new Set(["창업자", ...extractOccupationTags(textBlob)])),
          benefitTags: Array.from(new Set(["창업", ...extractBenefitTags(textBlob)])),
          householdTags: extractHouseholdTags(textBlob),
          rawPayload: { xml: b.substring(0, 1500) },
        };
      }

      if (remaining === null ? items.length < PER_PAGE : remaining === items.length) break;
      if (page === MAX_PAGES) throw new Error("창업공고 최대 조회 쪽수 초과");
      await new Promise((r) => setTimeout(r, 100));
    }
  },
};

export default collector;
