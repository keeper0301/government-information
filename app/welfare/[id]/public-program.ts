import { createAdminClient } from "@/lib/supabase/admin";
import { isSubstantiallyDuplicate } from "@/lib/utils";
import { WELFARE_EXCLUDED_FILTER } from "@/lib/listing-sources";
import { buildPolicyMetaDescription, buildSeoTitle } from "@/lib/policy-title";
import { getPublishedGuide, type EvidenceProgram } from "@/lib/policy/evidence-guide";
import { isPolicySearchPublic } from "@/lib/search-publication";
import type { Metadata } from "next";
import { verifiedClosure } from "@/lib/policy/verified-closure";
import { noticeMethod } from "@/lib/collectors/bizinfo-items";
import { legacyPeriod } from "@/lib/app-policy-period";

export async function readPublicProgram(id: string) {
  const read = (key: string) => createAdminClient()
    .from("welfare_programs")
    .select("*")
    .not("source_code", "in", WELFARE_EXCLUDED_FILTER)
    .not("is_hidden", "is", true)
    .eq("id", key)
    .single();
  let { data } = await read(id);
  // 저장 번호와 공유 주소는 보존한다. 연결이 끊기면 옛 글을 그대로 표시한다.
  if (data?.duplicate_of_id && data.source_code === "local-welfare" && /^WLF\d{8}$/.test(data.source_id ?? "")) {
    const { data: main } = await read(data.duplicate_of_id);
    if (main && !main.duplicate_of_id && main.source_code === data.source_code &&
        main.serv_id === data.source_id && main.source_url === data.source_url &&
        main.title === data.title && main.apply_start === data.apply_start && main.apply_end === data.apply_end) {
      data = {
        ...data,
        benefits: main.benefits || data.benefits,
        apply_method: main.apply_method || data.apply_method,
        required_documents: main.required_documents || data.required_documents,
        eligibility: main.eligibility || data.eligibility,
        selection_criteria: main.selection_criteria || data.selection_criteria,
      };
    }
  }
  // 공식 종료일을 알 수 없으므로 옛 예정일을 다시 채우지 않습니다.
  if (data && verifiedClosure(id, data.source_code, data.source_id))
    return { ...data, apply_start: null, apply_end: null };
  // 이미 검수한 설명의 비교 기준은 유지하고 원자료가 확실한 빈 항목만 채웁니다.
  if (data?.source_code === "bizinfo" && !data.apply_method && !data.policy_guidance) {
    const method = noticeMethod(data.raw_payload, data.source_id);
    if (method) data = { ...data, apply_method: method };
  }
  if (!data || data.apply_start !== null || data.apply_end !== null) return data;
  // 공고 원자료는 서버에서만 읽고 상세 화면과 검색 설명에 동일한 날짜를 쓴다.
  const dates = legacyPeriod(data.source_code, data.raw_payload?.reqstDt, data.raw_payload?.reqstBeginEndDe);
  return dates ? { ...data, ...dates } : data;
}

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const data = await readPublicProgram(id);
  if (!data) return { title: "복지 지원사업 — 정책알리미" };

  const descLen = (data.description || "").length;
  const period = data.apply_start && data.apply_end ? "x" : data.apply_start || data.apply_end || null;
  const summaryFields = [data.eligibility, data.benefits, period, data.apply_method];
  const filledCount = summaryFields.filter((v) => v && !isSubstantiallyDuplicate(v as string, data.description)).length;
  const metadataGuide = getPublishedGuide(data as unknown as EvidenceProgram);
  const hasInsight = !!metadataGuide;
  // "thin" 임계 — 2026-05-18 AdSense 재거절 후 엄격 강화.
  // 검수된 해설이 없으면 검색 제외 상태를 유지한다.
  // filledCount/descLen 충실 보조 조건은 폐기 — AdSense "low value content" 정책상
  // 정부 데이터 가공만으로는 부가가치 불충분 판정. 백필 완료 row 만 index.
  const isSparse = !hasInsight;
  // 회귀 감시: filledCount/descLen 도 함께 기록 (admin/insight-progress 진단용).
  void filledCount; void descLen;

  // 2026-06-11 title 정제 + 2026-06-15 CTR 개선 — 마감일이 미래인 정책엔 연도를 앞에 붙여
  // "최신 정보" 신호로 클릭 유도. 검색의도 키워드("신청자격·방법") 부착·잘림 방지는 헬퍼가 처리.
  // today 는 KST(UTC+9) 기준 — UTC 로 하면 한국 0~9시에 어제로 계산돼 만료 직후 정책에
  // 연도가 잠깐 남는다(교차 코드리뷰 P1). 마감 판정의 정확도를 위해 KST 로 고정.
  const today = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0];
  const seoTitle = buildSeoTitle({
    title: data.title,
    applyEnd: data.apply_end,
    today,
    keyword: "신청자격·방법",
    locality: data.region,
  });
  // 검색 설명에도 본문과 동일한 검수 조건을 적용한다.
  // 정부 원문 그대로면 여러 페이지 "동일 설명문 중복"(네이버 진단) + 딱딱해 CTR 낮음 → 해설로
  // 고유화·매력화. 없으면(noindex sparse) 정부 description fallback. 160자 cut(스니펫 권장).
  const metaDescription = buildPolicyMetaDescription({
    title: data.title,
    primary: metadataGuide ? metadataGuide.sections.map(section => section.text).join(" ") : data.description,
    target: data.target || data.eligibility,
    support: data.benefits,
    applyEnd: data.apply_end,
    source: data.source,
    locality: data.region,
  });
  return {
    title: seoTitle,
    description: metaDescription,
    // 자기참조 canonical — 미지정 시 layout 의 canonical:"/" 를 상속해
    // 모든 상세가 "루트의 중복" 으로 색인 거부됨 (2026-06-05 SC 미색인 진단).
    alternates: { canonical: `/welfare/${id}` },
    ...(isSparse || !isPolicySearchPublic(data as unknown as EvidenceProgram) ? { robots: { index: false, follow: true } } : {}),
  };
}
