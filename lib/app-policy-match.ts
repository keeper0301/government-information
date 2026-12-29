import { getRegionMatchPatterns } from './regions';
import type { WelfareProgram } from "./database.types";
import { OCCUPATION_TAGS } from "./tags/taxonomy";

export const choices: Record<string, string[]> = {
  지역: ["서울", "경기", "인천", "강원", "충북", "충남", "세종", "대전", "전북", "전남광주통합특별시",
    "경북", "경남", "대구", "울산", "부산", "제주", "전국"],
  분야: ["생계", "의료", "양육", "교육", "취업", "주거", "문화", "창업", "농림축산어업", "생활", "경영", "기술", "수출", "내수", "인력", "기타"],
  나이대: ["영유아", "학생", "청년", "중장년", "노년"],
  직업: OCCUPATION_TAGS.filter(v => v !== "전체"),
  가구: ["1인가구", "신혼부부", "한부모", "다문화"],
  자녀: ["자녀 있음", "다자녀"],
  "소득 조건": ["기초생활수급", "차상위"],
};

export type PolicyCard = Pick<WelfareProgram, "id" | "title" | "category" | "region" | "apply_end" |
  "occupation_tags" | "age_tags" | "household_tags" | "household_target_tags" | "income_target_level"> & { closesAt?: number; target?: string | null; apply_start?: string | null };
export type Preferences = Record<string, string>;

export function cleanPreferences(input: unknown): Preferences {
  if (!input || typeof input !== "object") return {};
  const values = input as Preferences;
  return Object.fromEntries(Object.keys(choices).filter(key => choices[key].includes(values[key]))
    .map(key => [key, values[key]]));
}

function businessOnly(card: PolicyCard) {
  return ["중소기업", "창업벤처", "소상공인", "기업"].includes(card.target?.trim() ?? "");
}

// 재수집 전의 두 행사만 공식 지역 목록으로 보완합니다. 인천이 포함된 다른 공고는 건드리지 않습니다.
const reviewedEvents = new Set([
  "c81c38c8-37bb-4a32-a36a-9b92a34d2f67",
  "ffbfe4cc-1ac6-4f1f-8ec5-316234c24ae5",
]);

// 점수는 탐색 순서에만 사용합니다. 지원 자격이나 실제 수급 가능성은 판정하지 않습니다.
export function rankPolicies(cards: PolicyCard[], selected: Preferences, today: string) {
  const now = Date.now();
  const patterns = selected.지역 ? getRegionMatchPatterns(selected.지역) : [];
  // 원본 카드를 바꾸지 않고 화면의 지역명과 추천 이유에도 같은 범위를 사용합니다.
  return cards.map(card => {
    if (card.region !== "전국" || !reviewedEvents.has(card.id) || !card.title.startsWith("[비수도권]")) return card;
    return { ...card, region: "부산,대구,전남광주통합특별시,대전,울산,세종,강원,충북,충남,전북,경북,경남,제주" };
  }).filter(card => {
    if (card.apply_end && card.apply_end.slice(0, 10) < today) return false;
    if (card.closesAt != null && now >= card.closesAt) return false;
    if (selected.분야 && selected.분야 !== card.category) return false;
    // 청년기업 등 사업자 공고는 연령만으로 개인 추천에 포함하지 않습니다.
    const business = businessOnly(card);
    if (business && selected.나이대 && !["자영업자", "소상공인", "창업자"].includes(selected.직업 ?? "")
      && !["창업", "경영", "기술", "수출", "내수"].includes(selected.분야 ?? "")) return false;
    // 대학생을 채용할 기업 공고는 대학생 본인의 신청 공고와 구분합니다.
    if (selected.직업 === "대학생") {
      if (business || /참여\s*기업|기업체\s*모집/.test(card.title)) return false;
      if (card.occupation_tags?.includes("대학생")
        && !/대학생|대학\s*재학|대학원생|학자금/.test(card.title + " " + (card.target ?? ""))) return false;
    }
    if (!selected.지역 || card.region === "전국") return true;
    // 각 지역의 시작만 비교해 경기도 광주시와 광주광역시를 구분한다.
    return card.region?.split(",").some(value => {
      const area = value.trim();
      return !area.startsWith("광주시") && patterns.some(prefix => area.startsWith(prefix));
    });
  }).map(card => {
    const family = [...(card.household_tags ?? []), ...(card.household_target_tags ?? [])];
    const reasons: string[] = [];
    if (selected.지역 && card.region && card.region !== "전국") reasons.push(selected.지역);
    if (card.category === selected.분야) reasons.push(card.category);
    if (!businessOnly(card) && card.age_tags?.includes(selected.나이대)) reasons.push(selected.나이대);
    if (card.occupation_tags?.includes(selected.직업)) reasons.push(selected.직업);
    const aliases: Record<string, string> = { "1인가구": "single", 한부모: "single_parent", 다자녀: "multi_child" };
    for (const value of [selected.가구, selected.자녀]) {
      if (value && (family.includes(value) || family.includes(aliases[value]))) reasons.push(value);
    }
    if (selected.자녀 && card.category === "양육") reasons.push("자녀 양육");
    if ((selected["소득 조건"] === "기초생활수급" && card.income_target_level === "low")
      || (selected["소득 조건"] === "차상위" && card.income_target_level === "mid_low")) reasons.push("소득 조건");
    if (selected.지역 && card.region === "전국") reasons.push("전국");
    const start = card.apply_start?.slice(0, 10);
    const end = card.apply_end?.slice(0, 10);
    const deadline = end ? "마감 " + end : "마감일은 공고 확인";
    const schedule = start && start > today ? "접수 예정 " + start + " · " + deadline
      : !start && !end ? "일정은 공고 확인" : deadline;
    return { card, reasons, schedule };
  }).filter(item => item.reasons.length > 0)
    .sort((a, b) => b.reasons.length - a.reasons.length ||
      (a.card.apply_end || "9999").localeCompare(b.card.apply_end || "9999") ||
      // 같은 조건과 마감일이면 선택한 지역의 공고를 먼저 보여 줍니다.
      (selected.지역 ? Number(a.card.region === "전국") - Number(b.card.region === "전국") : 0));
}
