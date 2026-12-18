import type { Official } from "./local-welfare-source";

// 원문 주소가 비었거나 교육청 관할로 표기된 사업만 별도로 대조한다.
// 목록 사업명, 목록 지역, 실제 지역, 담당 부서, 지원 조건 순이다.
const reviewed: Record<string, [string, string, string, string, string]> = {
  WLF00006759: ["전남 청년 희망일자리 지원사업", "전남광주통합특별시", "전라남도",
    "전남광주통합특별시 인구청년이민국 청년희망과", "도내 주소를 둔"],
  WLF00006509: ["중학교 학생 통학교통비 지원(제4학교군에서 제5학교군으로 진학하는 학생 통학교통비 지원)", "전남광주통합특별시", "광주광역시",
    "광주광역시교육청 광주광역시동부교육지원청 교육지원국 중등특수교육지원과", "광주양산초"],
  WLF00006695: ["육아휴직 대체인력 근로자 지원", "전남광주통합특별시", "광주광역시",
    "전남광주통합특별시 노동일자리정책관", "광주광역시 소재 우선지원대상기업"],
  WLF00006722: ["진폐의증환자 수당 지원", "강원특별자치도", "강원특별자치도",
    "강원특별자치도 복지보건국 장애인복지과", "도내 진폐의증환자"],
  WLF00006570: ["여성장애인 가사도우미 지원", "전남광주통합특별시", "광주광역시",
    "전남광주통합특별시 보건복지본부 복지정책관 장애인정책과", "임신·출산 또는 9세미만 자녀"],
  WLF00001843: ["다문화가족 자녀 방문학습지 지원", "강원특별자치도", "강원특별자치도",
    "강원특별자치도 복지보건국 여성청소년가족과", "다문화가족 자녀 중 취학 전"],
  WLF00001819: ["강원도 다문화복지신문 구독 지원", "강원특별자치도", "강원특별자치도",
    "강원특별자치도 복지보건국 여성청소년가족과", "도내 다문화가정"],
  WLF00006821: ["아이돌봄 지원사업", "전남광주통합특별시", "전라남도 영광군",
    "전남광주통합특별시 영광군 관광체육복지국 어르신행복과", "양육공백이 발생한 가정의 12세 이하 아동"],
  WLF00006766: ["외국인 자녀 보육료 지원", "전북특별자치도", "전북특별자치도",
    "전북특별자치도 복지여성보건국 사회복지정책과", "전북특별자치도내 어린이집"],
  WLF00006676: ["다둥이가정 육아용품 구입비 지원", "전남광주통합특별시", "전라남도",
    "전남광주통합특별시 인구청년이민국 인구정책과", "전라남도 내 주민등록"],
  WLF00006811: ["전세피해 주택임차인 주거비 지원", "전북특별자치도", "전북특별자치도",
    "전북특별자치도 건설교통국 주택건축과", "전북특별자치도내 주민등록거주자"],
};

type Listing = { sourceId: string; title: string; region?: string | null };
const compact = (value?: string | null) => (value ?? "").replace(/\s+/g, "");

// 목록과 원문의 지역 표기가 다른 경우 재수집 시에도 같은 기준을 쓴다.
export function expectedArea(item: Listing) {
  const rule = reviewed[item.sourceId];
  return rule && rule[0] === item.title && rule[1] === item.region ? rule[2] : null;
}

export function reviewedArea(item: Listing, detail: Official) {
  const rule = reviewed[item.sourceId];
  if (!rule || item.sourceId !== detail.wlfareInfoId || detail.wlfareInfoReldBztpCd !== "02") return null;
  const [name, listed, area, department, condition] = rule;
  if (item.title !== name || detail.wlfareInfoNm !== name || item.region !== listed ||
    detail.bizChrDeptNm?.trim() !== department) return null;
  const criteria = compact(detail.wlfareSprtTrgtCn) + "|" + compact(detail.wlfareSprtTrgtSlcrCn);
  if (!criteria.includes(compact(condition))) return null;
  if (item.sourceId === "WLF00006509") {
    if (detail.addr?.trim() !== "광주광역시교육청" || !criteria.includes("제4학교군")) return null;
  } else if (detail.addr == null || detail.addr.trim()) return null;
  return area;
}

// 새 번호로 등록된 사업도 종전 제목과 같은 관할인지 대조한다.
const previousNames: Record<string, string> = {
  WLF00002073: "장애인가정 출산지원금 지원 (전북특별자치도 군산시)",
  WLF00006727: "경상남도 교육지원 바우처사업",
};

export function titleVariants(item: Listing) {
  const prior = previousNames[item.sourceId];
  return prior && compact(prior) === compact(item.title) ? [item.title, prior] : [item.title];
}
