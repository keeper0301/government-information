import type { SupabaseClient } from "@supabase/supabase-js";
import type { CollectedItem } from "./index";
import { stripHtmlTags } from "@/lib/utils";

// 검수 문구와 다른 금융위 상품을 건너뛸 때, 원자료가 그대로인지 구분하는 용도로만 쓴다.
export function sameFinanceSource(item: CollectedItem, savedPayload: unknown) {
  const old = savedPayload as Record<string, unknown> | null;
  const raw = item.rawPayload as Record<string, unknown> | null;
  if (item.sourceCode !== "fsc" || !old || !raw || String(raw.snq) !== item.sourceId ||
    raw.prdExisYn !== "Y" || !raw.finPrdNm) return false;
  // 금융위 목록과 같이 제공기관이 없을 때만 취급기관으로 대조한다.
  const agency = !raw.ofrInstNm || raw.ofrInstNm === "-" ? raw.hdlInst : raw.ofrInstNm;
  if (!agency || agency === "-" || agency !== item.source) return false;
  // 기준월·파일 작성일과 괄호 등의 문자 표기만 제외한다. 누락, 추가, 빈 값 변경도 구분한다.
  const decode = (v: unknown) => typeof v === "string"
    ? v.replaceAll("&#40;", "(").replaceAll("&#41;", ")").replaceAll("&gt;", ">") : v;
  return [...new Set([...Object.keys(old), ...Object.keys(raw)])].every(key =>
    key === "basYm" || key === "fileWrtDt" ||
    (Object.hasOwn(old, key) && Object.hasOwn(raw, key) && decode(old[key]) === decode(raw[key])));
}

// 다른 수집처에 동일한 번호·제공처·상품명이 있는 신규 건만 보류한다.
// 금액이나 조건이 달라도 두 자료를 합치거나 기존 공고를 수정하지 않는다.
export async function financeDuplicates(db: SupabaseClient, source: string, items: CollectedItem[]) {
  const held = new Set<string>();
  const candidates = items.filter(item => /^\d+$/.test(item.sourceId) && item.source?.trim() && item.title.trim());
  if (!candidates.length) return held;
  const other = source === "kinfa" ? "fsc" : "kinfa";
  // 편집된 표시 제목은 유지하고 상대 기관 원자료에서 상품명 한 칸만 추가로 확인한다.
  const fields = other === "fsc"
    ? "source_id,title,source,original_title:raw_payload->>finPrdNm"
    : "source_id,title,source,original_title:raw_payload->>title";
  const {data,error} = await db.from("loan_programs").select(fields)
    .eq("source_code", other).in("source_id", candidates.map(item => item.sourceId));
  if (error || !Array.isArray(data)) throw new Error("금융상품 중복 확인 실패");
  for (const item of candidates) {
    const title = stripHtmlTags(item.title).trim();
    const agency = item.source.trim();
    if (data.some(row => {
      if (row.source_id !== item.sourceId || row.source?.trim() !== agency || !row.title) return false;
      const original = typeof row.original_title === "string" ? stripHtmlTags(row.original_title).trim() : "";
      if (original && (title === original || (source === "fsc" && title === original + " (" + agency + ")"))) return true;
      const existing = stripHtmlTags(row.title).trim();
      const [plain, full] = source === "kinfa" ? [title, existing] : [existing, title];
      return !!plain && (plain === full || full === plain + " (" + agency + ")");
    })) held.add(item.sourceId);
  }
  return held;
}

// 타 기관이 별도 번호로 게시한 동일 연도 공고의 확인된 표기 차이만 대조합니다.
function sbizTitles(title: string) {
  const titles = [title];
  if (/^20\d\d년 소상공인 정책자금 융자계획 공고\(수정\)$/.test(title)) {
    titles.push(title.replace("년 ", "년도 "));
  }
  const lips = title.match(/^「(20\d\d년 소상공인 투자연계 지원사업)」 립스\(LIPS\) 프로그램 소상공인 모집 공고$/);
  if (lips) titles.push(lips[1] + " 립스 프로그램 참여 소상공인 모집 공고");
  return titles;
}

async function sbizCandidates(db: SupabaseClient, items: CollectedItem[]) {
  const fields = "source_code,source_id,title,source,region,apply_start,apply_end";
  const titles = items.flatMap(item => sbizTitles(item.title));
  // 기존 번호는 제목이나 설명이 교정됐어도 원래 행과 연결을 유지합니다.
  const [own, welfare, loan] = await Promise.all([
    db.from("welfare_programs").select(fields).eq("source_code", "sbiz24")
      .in("source_id", items.map(item => item.sourceId)),
    db.from("welfare_programs").select(fields).in("title", titles),
    db.from("loan_programs").select(fields).in("title", titles),
  ]);
  if ([own, welfare, loan].some(result => result.error || !Array.isArray(result.data))) {
    throw new Error("소상공인24 공고 중복 확인 실패");
  }
  const other = [...welfare.data!, ...loan.data!];
  return items.filter(item => {
    if (own.data!.some(row => row.source_id === item.sourceId)) return false;
    const names = sbizTitles(item.title);
    return !other.some(row => {
      if (!names.includes(row.title) || row.source_code === "sbiz24") return false;
      if (row.source_code === "mss" && /^20\d\d년 (중소기업 수출지원사업|중소벤처기업부 소상공인 지원사업) 통합\s?공고$/.test(item.title)) return true;
      if (row.source_code === "semas-policy-fund" && /^20\d\d년도? 소상공인 정책자금 융자계획 공고\(수정\)$/.test(item.title)) return true;
      const region = item.region ?? (item.regionTags?.length === 1 ? item.regionTags[0] : null);
      if (!region || row.region !== region || !item.source || row.source !== item.source ||
          !item.applyEnd || row.apply_end !== item.applyEnd) return false;
      return (row.apply_start ?? null) === (item.applyStart ?? null) ||
        (row.source_code === "kstartup" && names.length === 2 && item.title.includes("립스(LIPS)"));
    });
  });
}

// 원본 번호와 연결은 그대로 두고, 새 공고가 확실히 겹칠 때만 저장을 건너뛴다.
export function noticeGuard(db: SupabaseClient, source: string) {
  if (source === "sbiz24") {
    const seen = new Set<string>();
    return async (items: CollectedItem[]) => {
      const unique = items.filter(item => {
        if (seen.has(item.sourceId)) return false;
        seen.add(item.sourceId);
        return true;
      });
      const ready: CollectedItem[] = [];
      for (let i = 0; i < unique.length; i += 10) {
        ready.push(...await sbizCandidates(db, unique.slice(i, i + 10)));
      }
      return ready;
    };
  }
  if (!["employment", "bizinfo", "smes", "kstartup"].includes(source)) return null;
  const seen = new Set<string>();
  return async (items: CollectedItem[]) => {
    const ready: CollectedItem[] = [];
    for (const table of ["loan", "welfare"] as const) {
      const candidates = items.filter(item => item.table === table);
      const store = table === "loan" ? "loan_programs" : "welfare_programs";
      // 긴 한글 제목 때문에 조회 주소가 지나치게 길어지지 않도록 묶음을 제한한다.
      for (let i = 0; i < candidates.length; i += 12) {
        const batch = candidates.slice(i, i + 12);
        const fields = "source_code,source_id,title,source,region,apply_start,apply_end";
        const {data, error} = await db.from(store).select(fields)
          .in("title", batch.map(item => stripHtmlTags(item.title).slice(0, 200)));
        if (error || !data) throw new Error("공고 중복 확인 실패");
        for (const item of batch) {
          const key = JSON.stringify([table, item.sourceCode, item.sourceId]);
          if (seen.has(key)) continue;
          seen.add(key);
          const title = stripHtmlTags(item.title).slice(0, 200);
          const sameNumber = data.some(row => row.source_code === item.sourceCode && row.source_id === item.sourceId);
          if (sameNumber && source === "employment") continue;
          const duplicate = !sameNumber && data.some(row =>
            row.source_code !== item.sourceCode && row.title === title &&
            !!item.applyEnd && row.apply_end === item.applyEnd &&
            (row.apply_start ?? null) === (item.applyStart ?? null) &&
            !!item.region && row.region === item.region && row.source === item.source);
          if (!duplicate) ready.push(item);
        }
      }
    }
    return ready;
  };
}
