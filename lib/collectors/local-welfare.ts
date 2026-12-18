// ============================================================
// 지자체 복지 (광역·기초 지자체 통합)
// ============================================================

import type { Collector } from "./index";
import { fetchLocalWelfarePage } from "./local-welfare-budget";
import {
  extractAgeTags,
  extractBenefitTags,
  extractHouseholdTags,
  extractOccupationTags,
  extractRegionTags,
} from "@/lib/tags/taxonomy";
import { isOutdatedByTitle, currentMinAllowedYear } from "@/lib/utils";

const API = "https://apis.data.go.kr/B554287/LocalGovernmentWelfareInformations/LcgvWelfarelist";
const KEY = process.env.DATA_GO_KR_API_KEY || "";

function parseXmlTag(block: string, tag: string): string | null {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? m[1].replace(/&amp;/g, "&").replace(/<[^>]*>/g, "").trim() : null;
}

export function mapCategory(text: string, title = ""): string {
  // 여러 주제가 섞여 있어도 방과후 수강료 사업은 교육비 지원이다.
  if (/방과후학교\s*자유수강권/.test(title)) return "교육";
  if (!text) return "소득";
  if (/주거|임대|월세|주택/.test(text)) return "주거";
  if (/취업|고용|일자리/.test(text)) return "취업";
  if (/양육|보육|출산|임신/.test(text)) return "양육";
  if (/의료|건강|장애/.test(text)) return "의료";
  if (/교육|학자금|장학/.test(text)) return "교육";
  if (/문화|여가|바우처|관광/.test(text)) return "문화";
  if (/소상공인|자영업|창업|중소기업/.test(text)) return "소상공인";
  if (/농업|어업|임업|귀농/.test(text)) return "농업";
  if (/재난|긴급|위기|이재민/.test(text)) return "재난";
  return "소득";
}

// 사업의 사회적 배경과 연령 상한을 노년층 지원 근거로 쓰지 않습니다.
export function localAgeTags(title: string, target: string, description: string) {
  const text = [title, target, description].join(" ");
  const evidence = text.replace(/고령화|조기\s*은퇴|65\s*세\s*미만/g, " ");
  return extractAgeTags(evidence);
}

const collector: Collector = {
  sourceCode: "local-welfare",
  label: "지자체 복지",
  enabled: () => !!KEY,

  async *fetch() {
    const minYear = currentMinAllowedYear();
    const PER_PAGE = 100;
    let totalPages = 1;
    const seen = new Set<string>();

    for (let page = 1; page <= totalPages; page++) {
      const params = new URLSearchParams({
        serviceKey: KEY,
        pageNo: String(page),
        numOfRows: String(PER_PAGE),
      });
      const xml = await fetchLocalWelfarePage(`${API}?${params}`);
      if (page === 1) {
        const tm = xml.match(/<totalCount>(\d+)<\/totalCount>/);
        // 포털은 500건을 요청해도 100건까지만 반환한다.
        const total = Number(tm?.[1]);
        if (!Number.isSafeInteger(total)) throw new Error("지자체 복지 목록 전체 건수 오류");
        totalPages = Math.ceil(total / PER_PAGE);
      }

      if (totalPages > 0 && !/<servList>[\s\S]*?<servId>[^<]+<\/servId>/.test(xml)) {
        throw new Error("지자체 복지 목록 빈 페이지 " + page);
      }
      const regex = /<servList>([\s\S]*?)<\/servList>/g;
      let m;
      while ((m = regex.exec(xml)) !== null) {
        const b = m[1];
        const servId = parseXmlTag(b, "servId");
        const title = parseXmlTag(b, "servNm");
        const sgg = parseXmlTag(b, "sggNm") || "";
        const ctpv = parseXmlTag(b, "ctpvNm") || "";
        if (!servId || !title || seen.has(servId)) continue;
        if (!ctpv || ctpv === "-" || sgg === "-") continue;
        seen.add(servId);

        const fullTitle = sgg ? `${title} (${ctpv} ${sgg})` : title;
        if (isOutdatedByTitle(fullTitle, minYear)) continue;

        const theme = parseXmlTag(b, "intrsThemaNmArray") || parseXmlTag(b, "servDgst") || "";
        const target = parseXmlTag(b, "trgterIndvdlNmArray") || "";
        const desc = parseXmlTag(b, "servDgst");
        const textBlob = [title, theme, target, desc, ctpv, sgg].filter(Boolean).join(" ");

        // regionTags: 광역 + 시군구 모두 태그로 — "전라남도" 와 "순천시" 둘 다
        // 검색/필터 가능하게. 이전엔 광역만 쓰던 탓에 "순천 정책" 검색이 title
        // ILIKE 외엔 걸리지 않았음.
        const regionTags = extractRegionTags(`${ctpv} ${sgg}`);
        if (regionTags.length === 0) continue;

        // region 컬럼: 이전엔 광역만("전라남도") 저장. 시군구까지 붙여 지역
        // 필터·region ILIKE 검색 정확도 ↑.
        const regionFull = sgg ? `${ctpv} ${sgg}` : ctpv || "전국";

        yield {
          sourceCode: "local-welfare",
          sourceId: servId,
          table: "welfare",
          title: fullTitle,
          category: mapCategory(theme, title),
          target,
          description: desc,
          benefits: parseXmlTag(b, "srvPvsnNm"),
          applyMethod: parseXmlTag(b, "aplyMtdNm"),
          applyUrl: parseXmlTag(b, "servDtlLink"),
          source: ctpv || "지자체",
          sourceUrl: parseXmlTag(b, "servDtlLink"),
          region: regionFull,
          regionTags,
          ageTags: localAgeTags(title, target, [theme, desc].join(" ")),
          occupationTags: extractOccupationTags(textBlob),
          benefitTags: extractBenefitTags(textBlob),
          householdTags: extractHouseholdTags(textBlob),
        };
      }
    }
  },
};

export default collector;
