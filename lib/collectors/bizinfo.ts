// 기업마당 지원사업정보 수집과 신청 지역 판정
// https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do 에서 최신 공고와 지역 태그를 함께 받습니다.

import type { Collector, CollectedItem } from "./index";
import { fetchWithTimeout } from "./index";
import { DISTRICTS_BY_PROVINCE, inferRegionFromTitle } from "@/lib/regions";
import {
  extractAgeTags,
  extractBenefitTags,
  extractHouseholdTags,
  extractOccupationTags,
  extractRegionTags,
  REGION_TAGS,
  type RegionTag,
  type BenefitTag,
} from "@/lib/tags/taxonomy";
import { isOutdatedByTitle, currentMinAllowedYear } from "@/lib/utils";

const API_URL = "https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do";
const KEY = process.env.BIZINFO_API_KEY || "";

import { extractBizinfoItems, noticeMethod, parsePeriod, parsePubDate, type BizinfoItem } from "./bizinfo-items";
export { extractBizinfoItems, parsePeriod, parsePubDate, type BizinfoItem };
// hashTags 파싱 + 표준 태그 매핑
// 단위 테스트에서 직접 호출하기 위해 export.
export function parseHashTags(hashStr: string | undefined | null) {
  const regionTags: RegionTag[] = [];
  const benefitTags: BenefitTag[] = [];
  if (!hashStr) return { regionTags, benefitTags };

  const tags = hashStr.split(/[,\s]+/).map((t) => t.trim()).filter(Boolean);
  for (const t of tags) {
    if ((REGION_TAGS as readonly string[]).includes(t)) {
      regionTags.push(t as RegionTag);
    }
    // 기업마당 분야: 금융·기술·인력·수출·내수·창업·경영·기타
    if (t === "금융") benefitTags.push("금융");
    if (t === "창업") benefitTags.push("창업");
    if (t === "인력") benefitTags.push("취업");
    // 나머지 분야는 benefit 태그로 매핑 안 함 (설명에서 재추출)
  }
  return { regionTags, benefitTags };
}

// 분야(lcategory) → welfare/loan 분류
// 단위 테스트에서 직접 호출하기 위해 export.
export function classifyTable(item: BizinfoItem): "welfare" | "loan" {
  const cat = item.lcategory || item.pldirSportRealmLclasCodeNm || "";
  if (/금융/.test(cat)) return "loan";
  const text = `${item.title} ${item.bsnsSumryCn}`;
  if (/대출|융자|보증/.test(text)) return "loan";
  return "welfare";
}

// 제목 첫 시군과 본문 소재 조건이 일치할 때만 지역 판정용 문구를 바꾼다.
export function regionalText(text: string, summary?: string | null): string {
  const district = text.match(/^\[전남광주\]\s+([가-힣]+[시군])(?=\s|$)/)?.[1];
  if (!district || !DISTRICTS_BY_PROVINCE.jeonnam.includes(district)) return text;
  if (!summary?.includes(district + " 소재")) return text;
  return text.replace(/^\[전남광주\]/, "[전남]");
}

// 행사명이나 예외 소재지에 들어 있는 지명보다 제목·소관 기관·신청 조건의 일치를 우선한다.
export function applicantRegion(title: string, owner?: string, summary = ""): RegionTag | null {
  const text = summary.replace(/<[^>]*>|&nbsp;/g, " ").replace(/\s+/g, "");
  // 통합 명칭만 보고 광주로 지정하지 않고 시군과 모집 근거를 함께 확인합니다.
  const district = title.match(/^\[전남광주\]\s+([가-힣]+[시군])\s/)?.[1];
  if (owner === "전남광주통합특별시" && district && DISTRICTS_BY_PROVINCE.jeonnam.includes(district)
    && (text.includes("신청대상지가" + district + "에") || (district === "진도군" && /(?:^|☞)관내사업장을둔농수특산물생산자/.test(text))
      || (title === "[전남광주] 곡성군 2027년 공동영농 확산지원 사업자 모집 공고" && text.includes("공동영농요건을충족한농업법인"))))
    return "전남";
  if (owner === "경기도" && /^\[경기\] (?:\d{4}년 )?서울리빙디자인페어 참가업체 모집/.test(title)
    && text.includes("이천시및경기도내업체중지원박람회개최성격과부합하는업체")) return "경기";
  const city = title.match(/^\[경기\]\s+([가-힣]+[시군])\s/)?.[1];
  if (city && owner === "경기도" && DISTRICTS_BY_PROVINCE.gyeonggi.includes(city)
    && text.includes(city + "에서는") && text.includes("관내식품제조가공업소")) return "경기";
  if (title.startsWith("[강원]") && owner === "강원특별자치도"
    && text.includes("강원특별자치도에기업부설연구소또는공장")) return "강원";
  return null;
}

async function fetchAll(): Promise<BizinfoItem[]> {
  const url = new URL(API_URL);
  url.searchParams.set("crtfcKey", KEY);
  url.searchParams.set("dataType", "json");
  url.searchParams.set("searchCnt", "0"); // 0 = 전체
  url.searchParams.set("pageUnit", "1500"); // 약 1400+건 한 번에
  // 2026-04-25 spec 변경: pageIndex 필수.
  // 미지정 시 {"reqErr":"페이지 번호를 입력해주세요."} 반환 → items 0건.
  url.searchParams.set("pageIndex", "1");

  const res = await fetchWithTimeout(url.toString(), {
    timeoutMs: 30000,
    retries: 4,
    retryDelayMs: 1000,
    headers: {
      "User-Agent": "Mozilla/5.0 keepioo-bot (+https://www.keepioo.com)",
    },
  });
  if (!res.ok) throw new Error(`bizinfo HTTP ${res.status}`);

  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`bizinfo JSON 아님 (키 확인): ${text.substring(0, 200)}`);
  }

  // bizinfo 가 spec 위반 시 {"reqErr":"..."} 형태 200 OK 로 반환 → 명시 throw
  const reqErr = (parsed as { reqErr?: string })?.reqErr;
  if (reqErr) throw new Error(`bizinfo reqErr: ${reqErr}`);

  // 응답 구조: 현재 { jsonArray: [...] }, 과거 { jsonArray: { item: [...] } } 또는 { item: [...] }
  return extractBizinfoItems(parsed);
}

const collector: Collector = {
  sourceCode: "bizinfo",
  label: "기업마당 지원사업정보",
  enabled: () => !!KEY,

  async *fetch({ lastFetchedAt }) {
    const minYear = currentMinAllowedYear();
    const items = await fetchAll();

    // 최신순 정렬 (pubDate DESC)
    items.sort((a, b) => {
      const pa = a.pubDate || a.creatPnttm || "";
      const pb = b.pubDate || b.creatPnttm || "";
      return pb.localeCompare(pa);
    });

    for (const it of items) {
      const sourceId = it.pblancId || it.seq;
      const title = it.pblancNm || it.title;
      if (!sourceId || !title) continue;

      if (isOutdatedByTitle(title, minYear)) continue;

      const publishedAt = parsePubDate(it.pubDate || it.creatPnttm);

      // 증분 수집 — 이미 아는 날짜보다 오래되면 skip
      if (lastFetchedAt && publishedAt && new Date(publishedAt) < lastFetchedAt) {
        continue;
      }

      const { start, end } = parsePeriod(it.reqstDt?.trim() || it.reqstBeginEndDe);
      const table = classifyTable(it);

      // 해시태그 기반 태그
      const { regionTags: hashRegions, benefitTags: hashBenefits } = parseHashTags(it.hashTags);

      // 본문 기반 태그 추출 + hashtag 병합
      const textBlob = [title, it.bsnsSumryCn, it.trgetNm, it.lcategory, it.hashTags]
        .filter(Boolean)
        .join(" ");

      const areaText = regionalText(textBlob, it.bsnsSumryCn);
      const applicant = applicantRegion(title, it.jrsdInsttNm, it.bsnsSumryCn);
      const regionTags = applicant ? [applicant] : Array.from(new Set([...hashRegions, ...extractRegionTags(areaText)]));
      if (regionTags.length === 0) regionTags.push("전국");

      const benefitTags = Array.from(new Set([...hashBenefits, ...extractBenefitTags(textBlob)]));
      // 중소기업·소상공인 대상이 대부분 — occupation 기본값 추가
      const occupationTags = extractOccupationTags(textBlob);
      if (occupationTags.length === 0 && (it.trgetNm || "").includes("중소기업")) {
        occupationTags.push("자영업자");
      }

      const citem: CollectedItem = {
        sourceCode: "bizinfo",
        sourceId,
        table,
        title,
        category: it.lcategory || it.pldirSportRealmLclasCodeNm || "기타",
        target: it.trgetNm || null,
        description: it.bsnsSumryCn || it.description || null,
        applyMethod: noticeMethod(it, sourceId),
        applyUrl: it.pblancUrl || it.link || null,
        applyStart: start,
        applyEnd: end,
        source: it.jrsdInsttNm || it.excInsttNm || "기업마당",
        sourceUrl: it.pblancUrl || it.link || null,
        region: applicant === "전남" ? "전라남도 " + title.split(/\s+/)[1] : regionTags[0] || inferRegionFromTitle(title) || "전국",
        publishedAt,
        regionTags,
        ageTags: extractAgeTags(textBlob),
        occupationTags,
        benefitTags,
        householdTags: extractHouseholdTags(textBlob),
        rawPayload: it,
      };

      yield citem;
    }
  },
};

export default collector;
