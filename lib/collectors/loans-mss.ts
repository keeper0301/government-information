// ============================================================
// 소상공인 지원사업 (MSS) - 기존 collect/route.ts 이식
// ============================================================

import type { Collector } from "./index";
import { portalPage } from "./index";
import {
  extractAgeTags,
  extractBenefitTags,
  extractHouseholdTags,
  extractRegionTags,
} from "@/lib/tags/taxonomy";
import { isOutdatedByTitle, currentMinAllowedYear } from "@/lib/utils";

const API = "https://apis.data.go.kr/1421000/mssBizService_v2/getbizList_v2";
const KEY = process.env.DATA_GO_KR_API_KEY || "";

function parseXmlTag(block: string, tag: string): string | null {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  if (!m) return null;
  return m[1]
    .replace(/<!\[CDATA\[/g, "")
    .replace(/\]\]>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// <item> 블록의 모든 태그를 {태그명: 정제문자열} dict 로 — raw_payload 저장용.
// mss data.go.kr API 가 별도 Detail 엔드포인트 없고 List 응답 필드도 공식 문서
// 확인 불가라, List 응답 전체를 DB 에 보존해두면 Phase 2 에서 detail-fetcher 가
// 추가 필드(예: 지원조건·모집분야·담당부서 등)를 raw_payload 에서 추출 가능.
// 기존 549 row 는 재수집될 때 채워짐 (source_code+source_id upsert).
function parseAllTags(block: string): Record<string, string> {
  const result: Record<string, string> = {};
  const regex = /<([a-zA-Z][\w-]*)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = regex.exec(block)) !== null) {
    const tag = m[1];
    const raw = m[2]
      .replace(/<!\[CDATA\[/g, "")
      .replace(/\]\]>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (raw) result[tag] = raw;
  }
  return result;
}

// 동일한 사업명도 공고 회차에 따라 조건이 다르므로 공식 공고 번호에만 적용한다.
const verifiedTargets: Record<string, string> = {
  "1058246": "배달·택배 실적이 있는 소상공인 · 이후 수정 공고에서 매출 기준 변경",
  "1058959": "배달·택배 실적이 있는 활동 소상공인 중 연 매출 3억 원 이하",
  "1059960": "사업관리시스템에 등록된 중소·중견 스마트제조·스마트서비스 공급기업",
  "1064197": "창업지원사업별로 대상이 다릅니다. 개별 모집 공고를 확인하세요.",
  "1064362": "지역특화 프로젝트 참여 중소기업 · 세부 사업별 요건 확인",
  "1064384": "자영업자 고용보험에 가입한 소상공인",
  "1066759": "이전 공고입니다. 2026년 스타트업 법률지원사업 수정 공고를 확인하세요.",
  "1067632": "창업기업과 예비창업자 · 수정 공고에서 예비창업자 전체로 확대"
};

function mapLoanCategory(text: string): string {
  if (/보증/.test(text)) return "보증";
  if (/지원금|보조/.test(text)) return "지원금";
  return "대출";
}

const collector: Collector = {
  sourceCode: "mss",
  label: "소상공인 지원사업 (MSS)",
  enabled: () => !!KEY,

  async *fetch() {
    const minYear = currentMinAllowedYear();
    const PER_PAGE = 100;
    // Phase 1 (66b97aa) 에서 parseAllTags 가 추가된 뒤 누적 데이터(656건) +
    // 페이지당 무거운 정규식 처리로 5페이지 수집이 Vercel 60s maxDuration 을
    // 초과 → HTTP 504 timeout 으로 24일 cron 부터 계속 실패.
    // 4페이지 × 100 = 400건 cap 으로 60s 안에 들어오게 축소. 발행일 desc 정렬이라
    // 잘리는 256건은 가장 오래된 종료 공고 → 운영 영향 미미.
    // 초기 추정치도 4 로 맞춰 totalCount 헤더를 못 받았을 때 같은 cap 유지.
    const PAGE_CAP = 4;
    let totalPages = PAGE_CAP;

    for (let page = 1; page <= totalPages; page++) {
      const params = new URLSearchParams({
        serviceKey: KEY,
        pageNo: String(page),
        numOfRows: String(PER_PAGE),
      });
      // 2026-04-25: mss data.go.kr backend 가 User-Agent 없는 요청을 차단하기
      // 시작 (응답 본문: "Error forwarding request to backend server").
      // korea-kr 와 동일 UA 식별자로 통과시킴. 다른 data.go.kr collector
      // (bokjiro/kinfa/fsc 등) 는 현재 UA 없이도 정상이라 mss 만 fix.
      const xml = (await portalPage(`${API}?${params}`, page, { "User-Agent": "Mozilla/5.0 keepioo-bot (+https://www.keepioo.com)" })).xml();

      if (page === 1) {
        const tm = xml.match(/<totalCount>(\d+)<\/totalCount>/);
        if (tm) totalPages = Math.min(Math.ceil(parseInt(tm[1]) / PER_PAGE), PAGE_CAP);
      }

      const regex = /<item>([\s\S]*?)<\/item>/g;
      let m;
      while ((m = regex.exec(xml)) !== null) {
        const b = m[1];
        const title = parseXmlTag(b, "title");
        const viewUrl = parseXmlTag(b, "viewUrl");
        const sourceId = viewUrl ? viewUrl.split("/").pop() || viewUrl : title || "";
        if (!title || !sourceId) continue;

        if (isOutdatedByTitle(title, minYear)) continue;

        const content = parseXmlTag(b, "dataContents") || "";
        const textBlob = [title, content].join(" ");

        const regionTags = extractRegionTags(textBlob);
        if (regionTags.length === 0) regionTags.push("전국");

        yield {
          sourceCode: "mss",
          sourceId,
          table: "loan",
          title,
          category: mapLoanCategory(title),
          target: verifiedTargets[viewUrl?.match(/[?&]bcIdx=(\d+)(?:&|$)/)?.[1] ?? ""] ?? "지원 자격은 해당 공고에서 확인하세요.",
          description: content.substring(0, 1500),
          applyUrl: viewUrl,
          applyStart: parseXmlTag(b, "applicationStartDate"),
          applyEnd: parseXmlTag(b, "applicationEndDate"),
          source: "중소벤처기업부",
          sourceUrl: viewUrl,
          regionTags,
          ageTags: extractAgeTags(textBlob),
          occupationTags: ["소상공인", "자영업자"],
          benefitTags: Array.from(new Set(["금융", ...extractBenefitTags(textBlob)])),
          householdTags: extractHouseholdTags(textBlob),
          // Phase 1: 전체 XML 태그를 dict 로 보존 — Phase 2 에서 detail-fetcher 가
          // 추가 필드(ex: 지원조건·모집분야·첨부파일) 추출 시 외부 API 재호출 없이
          // DB 원본 파싱 가능 (youthcenter 와 동일 패턴, be3e5dc 참고).
          rawPayload: parseAllTags(b),
        };
      }
    }
  },
};

export default collector;
