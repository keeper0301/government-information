import type { Collector } from "./index";
import { fetchWithTimeout } from "./index";
import { parsePeriod } from "./bizinfo-items";
import { extractBenefitTags, extractRegionTags, REGION_TAGS, type RegionTag } from "@/lib/tags/taxonomy";
import { stripHtmlTags } from "@/lib/utils";

// 행사 장소가 전국이어도 신청 대상은 공고의 지역 표기를 따릅니다.
function eventArea(title: string, area: unknown, hashtags: unknown) {
  const region = typeof area === "string" ? area.trim() : "";
  if (!title.startsWith("[비수도권]") || (region && region !== "전국"))
    return { region: region || "지역 확인 필요", regionTags: extractRegionTags(region) };
  const tags = typeof hashtags === "string" ? hashtags.split(",") : [];
  const regions = tags.map(tag => tag.trim().replace(/^#/, ""))
    .map(tag => tag === "전남광주" ? "전남광주통합특별시" : tag)
    .filter((tag): tag is RegionTag => tag !== "전국" && REGION_TAGS.some(name => name === tag));
  const regionTags = [...new Set(regions)];
  return { region: regionTags.join(",") || "지역 확인 필요", regionTags };
}

// 기업마당 행사 전용 목록. 중기부 사업공고를 다시 저장하지 않는다.
const collector: Collector = {
  sourceCode: "smes",
  label: "기업마당 행사·교육",
  enabled: () => !!process.env.BIZINFO_API_KEY,
  async *fetch() {
    const url = new URL("https://www.bizinfo.go.kr/uss/rss/bizinfoEventApi.do");
    url.search = new URLSearchParams({
      crtfcKey: process.env.BIZINFO_API_KEY || "", dataType: "json",
      searchCnt: "0", pageIndex: "1", pageUnit: "1500",
    }).toString();
    const response = await fetchWithTimeout(url.toString()).catch(error => {
      if (error instanceof Error && error.message === "요청 한도 오류 429") throw error;
      throw new Error("기업마당 행사 연결 실패");
    });
    if (!response.ok) throw new Error(`기업마당 행사 조회 실패 ${response.status}`);
    const rows = (await response.json().catch(() => null))?.jsonArray;
    if (!Array.isArray(rows) || (rows[0]?.totCnt != null && Number(rows[0].totCnt) !== rows.length)) {
      throw new Error("기업마당 행사 목록 응답 오류");
    }
    for (const event of rows) {
      if (!/^EVEN_\d+$/.test(event?.eventInfoId) || !event.nttNm?.trim() || !event.bizinfoUrl)
        throw new Error("기업마당 행사 번호·제목·주소 오류");
      const detail = new URL(event.bizinfoUrl, url.origin);
      if (detail.origin !== url.origin || detail.searchParams.get("eventInfoId") !== event.eventInfoId)
        throw new Error("기업마당 행사 상세 주소 오류");

      // 행사일과 접수일은 다르다. 등록 전 이미 끝난 것으로 적힌 기한도 임의 보정하지 않는다.
      const publishedAt = parsePeriod(event.registDe).start;
      const {start,end} = parsePeriod(event.rceptPd);
      const inconsistent = !!(end && publishedAt && end < publishedAt);
      const title = stripHtmlTags(event.nttNm);
      // 전북 설명회 첨부 공고에서 확인한 접수 시각입니다. 일정이 바뀌면 다시 확인합니다.
      const verified = !inconsistent && event.eventInfoId === "EVEN_000000000070007"
        && detail.href === "https://www.bizinfo.go.kr/web/lay1/bbs/S1T122C127/AX/210/view.do?eventInfoId=EVEN_000000000070007"
        && title === "[전북] 2027년 중소기업 수출지원시책 설명회"
        && event.eventBeginEndDe === "20270112 ~ 20270112"
        && event.rceptPd === "2026-12-24 ~ 2027-01-07";
      yield {
        table: "welfare", sourceCode: "smes", sourceId: event.eventInfoId,
        title, category: event.eventInfoTyNm || "행사",
        source: event.originEngnNm || "기업마당", description: stripHtmlTags(event.nttCn || ""),
        ...eventArea(title, event.areaNm, event.hashtags),
        benefitTags: extractBenefitTags(title), sourceUrl: detail.href, applyUrl: detail.href,
        publishedAt, applyStart: inconsistent ? null : start, applyEnd: inconsistent ? null : end,
        applyMethod: verified ? "수출통합지원시스템(jbexport.or.kr)에서 신청합니다. 신청 마감: 2027년 1월 7일 오후 5시. 현장 참석은 선착순 약 100명이며, 온라인 참석은 모집 공고의 줌 링크를 확인하세요." : null,
        rawPayload: event,
      };
    }
  },
};

export default collector;
