import type { SupabaseClient } from "@supabase/supabase-js";
import { LOAN_EXCLUDED_FILTER, WELFARE_EXCLUDED_FILTER } from "@/lib/listing-sources";
import { koreanDay, programDeadline } from "@/lib/policy/application-deadline";
import { quarterlyDisplay, welfareEndFilter } from "@/lib/policy/quarterly-periods";
import { verifiedClosure } from "@/lib/policy/verified-closure";

export type AgeSlug = "youth" | "middle" | "senior" | "parent" | "student";
type Table = "welfare_programs" | "loan_programs";

export interface AgeCategory {
  slug: AgeSlug;
  label: string;
  shortLabel: string;
  description: string;
  // 분류만으로 자격을 단정하지 않도록 제목이나 지원 대상·자격에도 근거를 요구합니다.
  evidence: string[];
}

export const AGE_CATALOG: Record<AgeSlug, AgeCategory> = {
  youth: {
    slug: "youth", label: "청년", shortLabel: "청년",
    description: "청년의 주거·취업·창업 등을 지원하는 정책을 모았습니다.",
    evidence: ["청년"],
  },
  middle: {
    slug: "middle", label: "중장년", shortLabel: "중장년",
    description: "중장년의 일자리·창업·생활 지원 정책을 모았습니다.",
    evidence: ["중년", "장년"],
  },
  senior: {
    slug: "senior", label: "노년", shortLabel: "노년",
    description: "어르신을 위한 생활·의료·돌봄 지원 정책을 모았습니다.",
    evidence: ["어르신", "노인", "고령자", "노년", "60세 이상", "65세 이상", "70세 이상", "75세 이상"],
  },
  parent: {
    slug: "parent", label: "육아·자녀양육", shortLabel: "육아",
    description: "다자녀·한부모 가정과 관련된 양육·교육·생활 지원 정책을 모았습니다.",
    evidence: ["다자녀", "한부모", "한 부모", "다둥이", "자녀", "모자가족", "부자가족"],
  },
  student: {
    slug: "student", label: "학생", shortLabel: "학생",
    description: "학생과 관련된 학비·장학금·생활비 지원 정책을 모았습니다.",
    evidence: ["학생", "재학", "휴학", "학자금", "장학금", "대학원생"],
  },
};

export const AGE_SLUGS = Object.keys(AGE_CATALOG) as AgeSlug[];
export const DISPLAY_LIMIT = 50;

export function getAgeCategory(slug: string): AgeCategory | null {
  return Object.hasOwn(AGE_CATALOG, slug) ? AGE_CATALOG[slug as AgeSlug] : null;
}

// 기업이 돕는 대상이나 연령 제한의 예외에만 등장하는 표현은 신청 자격으로 보지 않습니다.
function indirectMention(slug: AgeSlug, row: { title?: string; target?: string; eligibility?: string; source_code?: string }) {
  const text = [row.target, row.eligibility].join(" ");
  if (slug === "senior") {
    if (/노인.*편의시설.*설치/.test(text)) return true;
    if (row.source_code === "kstartup" || row.source_code === "bizinfo") {
      return !/노년|고령자|어르신|노인/.test(row.title ?? "") && !/(60|65|70|75)세\s*이상/.test(text);
    }
  }
  return slug === "student" && /유학생[^.\n]*연령\s*제한\s*제외/.test(text)
    && !/재학|휴학|학자금|장학금/.test(text);
}

// 목록과 사이트맵은 동일한 공개 조건으로 최대 50건을 확인합니다.
// 사이트맵은 전체 원문 대신 마감·분기 판정에 필요한 항목만 받습니다.
export async function loadAgePrograms(client: SupabaseClient, table: Table, slug: AgeSlug, compact = false) {
  const today = koreanDay();
  const welfare = table === "welfare_programs";
  const cat = AGE_CATALOG[slug];
  const source = client.from(table);
  const selected = compact
    ? source.select("id,title,target,eligibility,source_code,source_id,apply_end,apply_method,source_url,apply_start")
    : source.select("*");
  let query = selected
    .not("source_code", "in", welfare ? WELFARE_EXCLUDED_FILTER : LOAN_EXCLUDED_FILTER)
    .not("is_hidden", "is", true)
    .is("duplicate_of_id", null)
    .or(welfare ? welfareEndFilter(today) : `apply_end.gte.${today},apply_end.is.null`);
  if (!welfare) query = query.not("title", "like", "[과거 상품]%");
  query = slug === "parent"
    ? query.overlaps("household_target_tags", ["multi_child", "single_parent", "다자녀", "한부모"])
    : query.contains("age_tags", [cat.shortLabel]);
  const evidence = ["title", "target", "eligibility"].flatMap(field =>
    cat.evidence.map(term => `${field}.ilike.*${term}*`));
  const { data, error } = await query.or(evidence.join(","))
    .order("apply_end", { ascending: true, nullsFirst: false }).order("id").limit(DISPLAY_LIMIT);

  // 실패를 0건으로 저장하지 않아 다음 갱신 때까지 직전 정상 화면을 유지합니다.
  if (error || !data) throw new Error("대상별 정책 조회 실패", { cause: error });
  return data.filter(row => {
    if (indirectMention(slug, row)) return false;
    if (welfare && verifiedClosure(row.id, row.source_code, row.source_id)) return false;
    const quarterly = welfare ? quarterlyDisplay(row) : null;
    return !(quarterly?.deadline ?? programDeadline(row)).isClosed;
  });
}

export async function getAgeCounts(client: SupabaseClient, table: Table) {
  const counts = await Promise.all(AGE_SLUGS.map(async slug => {
    const rows = await loadAgePrograms(client, table, slug, true);
    return [slug, rows.length] as const;
  }));
  return new Map(counts);
}
