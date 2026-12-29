import { readPublicProgram } from "./public-program";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShareButton } from "@/components/share-button";
import { RelatedPrograms } from "@/components/related-programs";
import { GovernmentServiceSchema, BreadcrumbSchema, FAQSchema } from "@/components/json-ld";
import { ProgramViewTracker } from "@/components/analytics/program-view-tracker";
import { BookmarkButton } from "@/components/bookmark-button";
import { verifiedClosure } from "@/lib/policy/verified-closure";
import { quarterlyDisplay } from "@/lib/policy/quarterly-periods";
import { applicationCloseTime, applicationStatus } from "@/lib/policy/application-deadline";
import { TimedApplyDetail } from "@/components/policy/timed-apply-detail";
import { getRelatedPrograms } from "@/lib/programs";
import { isSubstantiallyDuplicate } from "@/lib/utils";
import { AdminAutoConfirmBadge } from "@/components/admin/admin-auto-confirm-badge";
import { getPublishedGuide, type EvidenceProgram } from "@/lib/policy/evidence-guide";
import { ApplyActionDetail } from "@/components/policy/apply-action-detail";
import { buildPolicyFaqs } from "@/lib/policy-faq";
import { projectDeadlines } from "@/lib/policy/apply-action-model";

export const revalidate = 3600;

// 2026-06-13 — Next16 정적 ISR 필수 설정 (region 페이지 검증된 패턴).
// force-static: 프리렌더 강제 + 데이터 캐시 + cookies/headers/useSearchParams 를 빈 값
//   반환(throw 대신). 이게 없으면 Supabase fetch(no-store 류)가 정적 렌더와 충돌해
//   런타임 첫 요청에서 DYNAMIC_SERVER_USAGE 500 발생(2026-06-13 사고 — Next docs
//   incremental-static-regeneration.md L576 + caching-without-cache-components.md L104).
export const dynamic = "force-static";
// generateStaticParams [] = 빌드 prebuild 0, 모든 id 는 on-demand 첫 요청 렌더 후 revalidate(1h)
//   CDN 캐시(ISR). dynamicParams 기본 true 라 신규 id 도 정상 처리(region 은 false=닫힌집합).
export async function generateStaticParams() {
  return [];
}

type Props = {
  params: Promise<{ id: string }>;
};

export { generateMetadata } from "./public-program";

export default async function WelfareDetailPage({ params }: Props) {
  const { id } = await params;
  const program = await readPublicProgram(id);
  if (!program) notFound();

  // 2026-06-13 정적 ISR 전환 — 아래 3가지는 모두 쿠키(auth.getUser)를 읽어 페이지를
  // 동적으로 만들어 캐시를 깨므로 클라이언트로 이전했다:
  //   · view_count 증가 → ProgramViewTracker → /api/events/track(program_view) 가 증가
  //   · 북마크 초기상태·로그인 여부 → BookmarkButton 자체 self-fetch
  //   · 관리자 자동등록 배지 → AdminAutoConfirmBadge(클라이언트 admin 판정 + candidateId)
  // 관련정책은 비개인화 정적 추천(profile=null). 로그인 사용자 개인화는 추후 클라 보강 가능.
  const closesAt = applicationCloseTime(program.apply_end, program.apply_method);
  const early = verifiedClosure(program.id, program.source_code, program.source_id);
  const quarterly = early ? null : quarterlyDisplay(program);
  const { dday, isClosed } = early ? { dday: null, isClosed: true }
    : quarterly?.deadline ?? applicationStatus(program.apply_end, closesAt);
  const Detail = quarterly || closesAt === null ? ApplyActionDetail : TimedApplyDetail;
  const period = early ? "조기 마감" : program.apply_start && program.apply_end
    ? `${program.apply_start} ~ ${program.apply_end}`
    : program.apply_start
    ? `${program.apply_start} ~`
    : program.apply_end
    ? `~ ${program.apply_end}`
    : null;

  const publishedGuide = getPublishedGuide(program as unknown as EvidenceProgram);
  // 정적 ISR — 관련정책은 비개인화(profile signals 없이). 모든 방문자 동일 추천.
  const related = await getRelatedPrograms(
    "welfare",
    program.category,
    program.id,
    program.region,
    4,
    null,
  );

  // 핵심 정보 4종 — value 있고, 본문 description 과 사실상 같지 않은 것만 표시.
  // (대출과 달리 복지는 다른 데이터 소스라 중복 비율 0% 였지만, 동일 가드로 통일.)
  const summaryFields: { label: string; value: string | null }[] = [
    { label: "자격 요건", value: program.eligibility },
    { label: "혜택 내용", value: program.benefits },
    { label: "신청 기간", value: projectDeadlines(
      program.source_url, program.description, program.apply_start, program.apply_end,
    ) ?? period },
    { label: "신청 방법", value: program.apply_method },
  ];
  const filledSummary = summaryFields.filter(
    (f) => f.value && !isSubstantiallyDuplicate(f.value, program.description),
  );
  // FAQ 구조화 데이터 — 충실한 핵심정보만 Q&A 로 (AI 검색·네이버 이해 보조, 2026-06-15 CTR).
  const faqs = buildPolicyFaqs(filledSummary);


  return (
    <main className="bg-grey-50 pt-28 pb-8">
      <GovernmentServiceSchema
        name={program.title}
        description={program.description || ""}
        url={`${process.env.NEXT_PUBLIC_SITE_URL || "https://www.keepioo.com"}/welfare/${program.id}`}
        provider={program.source}
        category={program.category}
      />
      <BreadcrumbSchema
        items={[
          { name: "홈", url: process.env.NEXT_PUBLIC_SITE_URL || "https://www.keepioo.com" },
          { name: "복지정보", url: `${process.env.NEXT_PUBLIC_SITE_URL || "https://www.keepioo.com"}/welfare` },
          { name: program.title, url: `${process.env.NEXT_PUBLIC_SITE_URL || "https://www.keepioo.com"}/welfare/${program.id}` },
        ]}
      />
      {faqs.length > 0 && <FAQSchema questions={faqs} />}

      <div className="mx-auto max-w-content px-5 lg:px-10">
      {/* Breadcrumb */}
      <nav className="text-sm text-grey-700 mb-6">
        <Link href="/welfare" className="font-medium no-underline hover:text-blue-500 transition-colors">복지 지원사업</Link>
        <span className="mx-2 text-grey-600">&gt;</span>
        <span className="text-grey-900 font-medium">{program.title.length > 30 ? program.title.substring(0, 30) + "..." : program.title}</span>
      </nav>

      {/* admin 전용 자동 등록 배지 — 클라이언트에서 admin 판정(정적 ISR 유지).
          일반 사용자·크롤러는 서버 액션 미호출 → 렌더 0 (SEO/UX 영향 0). */}
      {program.auto_confirm_tier && (
        <AdminAutoConfirmBadge
          table="welfare_programs"
          programId={program.id}
          tier={program.auto_confirm_tier as "high" | "mid"}
          isHidden={!!program.is_hidden}
          autoConfirmedAt={program.auto_confirmed_at ?? null}
        />
      )}

      <ProgramViewTracker
        programId={program.id}
        programTable="welfare_programs"
        sourcePage={`/welfare/${program.id}`}
      />

      {early && <p role="status">기업마당에서 조기 마감을 확인했습니다. 기존 마감일 전에 접수가 종료됐습니다.</p>}
      {quarterly && !isClosed && <p role="status" className="mb-3 font-semibold text-blue-700">{quarterly.label}</p>}
      <Detail closesAt={closesAt ?? 0}
        kind="welfare"
        programId={program.id}
        sourcePage={`/welfare/${program.id}`}
        title={program.title}
        target={program.target}
        region={program.region}
        district={program.district}
        source={program.source}
        sourceUrl={program.source_url}
        updatedAt={program.updated_at}
        eligibility={program.eligibility}
        benefits={program.benefits}
        loanAmount={null}
        interestRate={null}
        applyMethod={program.apply_method}
        applyUrl={program.apply_url}
        applyStart={program.apply_start}
        applyEnd={program.apply_end}
        contactInfo={program.contact_info}
        description={program.description}
        detailedContent={program.detailed_content}
        selectionCriteria={program.selection_criteria}
        requiredDocuments={program.required_documents}
        repaymentPeriod={null}
        dday={dday}
        isClosed={isClosed}
        guide={publishedGuide}
        reviewCheckedAt={publishedGuide?.source.checkedAt ?? null}
        reviewReviewedAt={publishedGuide?.reviewedAt ?? null}
      />

      <div className="mb-8 mt-4 flex flex-wrap gap-3">
        <ShareButton />
        <BookmarkButton programType="welfare" programId={program.id}
          reminderDate={isClosed || dday == null ? null : quarterly ? quarterly.deadline.endDate : program.apply_end} />
        <Link
          href={`/welfare/${program.id}/draft`}
          className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-blue-50 px-5 text-[15px] font-semibold text-blue-700 no-underline"
        >
          Pro 신청서 초안
        </Link>
      </div>

      <RelatedPrograms programs={related} />
      <p data-app-banner-content className="mt-8 mb-4 text-[12px] leading-[1.6] text-grey-500">
        최종 신청 조건은 공식 기관 공고에서 다시 확인하세요.
      </p>
      </div>
    </main>
  );
}
