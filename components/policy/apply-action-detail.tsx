import { appDocuments } from "@/lib/app-documents";
import { Suspense } from "react";
import { ApplyClickTracker } from "@/components/analytics/apply-click-tracker";
import { PhoneClickLink } from "@/components/analytics/phone-click-link";
import { PolicyGuideBox } from "@/components/policy/PolicyGuideBox";
import { AdminReviewStatus } from "@/components/policy/admin-review-status";
import { ApplyAlimtalkIntent } from "@/components/policy/apply-alimtalk-intent";
import { ApplySummary } from "@/components/policy/apply-summary";
import { DaeguBranchContact } from "@/components/policy/daegu-branch-contact";
import { ApplyBottomBar } from "@/components/policy/apply-bottom-bar";
import { CollapsedOriginal } from "@/components/policy/collapsed-original";
import { DetailSignupCard, DetailSignupCardView } from "@/components/policy/detail-signup-card";
import { VisitInfoTracker } from "@/components/policy/visit-info-tracker";
import type { EvidenceGuide } from "@/lib/policy/evidence-guide";
import {
  buildApplyActionModel,
  CONFIRM_STEP,
  loanConsultation,
  type ApplyActionInput,
  type ApplySecondary,
  type ApplyStep,
} from "@/lib/policy/apply-action-model";

type Props = ApplyActionInput & {
  appClosesAt?: number;
  programId: string;
  kind: "welfare" | "loan";
  sourcePage: string;
  guide: EvidenceGuide | null;
  reviewCheckedAt: string | null;
  reviewReviewedAt: string | null;
  signupViewer?: { loggedIn: boolean; matchCount: number | null };
};

function SectionTitle({ index, children }: { index: number; children: string }) {
  return (
    <h2 className="mb-4 flex items-center gap-2 text-[16px] font-bold text-grey-900">
      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FF5C6C] text-[13px] font-bold text-white">
        {index}
      </span>
      {children}
    </h2>
  );
}

function ContactButton({
  action,
  programId,
  programTable,
  sourcePage,
}: {
  action: ApplySecondary;
  programId: string;
  programTable: "welfare_programs" | "loan_programs";
  sourcePage: string;
}) {
  const className = "mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-grey-100 px-4 text-center text-[15px] font-semibold text-grey-900 no-underline";
  if (action.type === "phone") {
    return (
      <PhoneClickLink programId={programId} programTable={programTable} sourcePage={sourcePage} href={action.tel} className={className}>
        📞 {action.display}
      </PhoneClickLink>
    );
  }
  return (
    <a href={action.href} target="_blank" rel="noopener noreferrer" className={className}>
      출처 보기
    </a>
  );
}

function StepItem({
  step,
  index,
  programId,
  programTable,
  sourcePage,
}: {
  step: ApplyStep;
  index: number;
  programId: string;
  programTable: "welfare_programs" | "loan_programs";
  sourcePage: string;
}) {
  const marker = (
    <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[13px] font-bold text-blue-600">
      {index}
    </span>
  );
  if (step.external && step.href) {
    return (
      <li className="flex items-start gap-3">
        {marker}
        <ApplyClickTracker
          programId={programId}
          programTable={programTable}
          sourcePage={sourcePage}
          href={step.href}
          className="min-h-11 text-[15px] font-semibold leading-[1.6] text-blue-600 no-underline"
        >
          {step.text} ↗
        </ApplyClickTracker>
      </li>
    );
  }
  return (
    <li className="flex items-start gap-3">
      {marker}
      <p className="min-h-11 text-[15px] leading-[1.6] text-grey-800">{step.text}</p>
    </li>
  );
}

function ApplyHowSection({
  how,
  direct,
  steps,
  contactAction,
  programId,
  programTable,
  sourcePage,
}: {
  how: string;
  direct: boolean;
  steps: ApplyStep[];
  contactAction: ApplySecondary | null;
  programId: string;
  programTable: "welfare_programs" | "loan_programs";
  sourcePage: string;
}) {
  // 링크와 순서가 있는 절차는 유지하고, 요약과 같은 첫 설명만 생략한다.
  const welfare = programTable === "welfare_programs" && !direct;
  const repeated = welfare && !steps[0]?.href && steps[0]?.text === how;
  const remaining = repeated ? steps.slice(1) : steps;
  const notice = welfare && remaining.some(step => !step.href && step.text === CONFIRM_STEP);
  const items = notice ? remaining.filter(step => step.href || step.text !== CONFIRM_STEP) : remaining;
  const heading = direct ? "별도 신청이 필요 없어요"
    : repeated ? "신청 전 확인 사항" : "신청은 이렇게 해요";
  return (
    <>
      <SectionTitle index={2}>{heading}</SectionTitle>
      {direct ? <p className="text-[15px] leading-relaxed text-grey-900">{steps[0]?.text}</p>
        : repeated && items.every(step => !step.href) ? items.map(({ text }, index) => {
          // 이미 안내한 첫 단계를 빼고 나머지 설명을 1번부터 다시 매기지 않는다.
          const field = text.match(/^(신청서류|지급방법): (.+)$/);
          return (
            <p key={index} className="mt-3 text-[15px] leading-relaxed text-grey-800 [overflow-wrap:anywhere]">
              {field ? <><strong className="block text-grey-900">{field[1]}</strong>{field[2]}</> : text}
            </p>
          );
        }) : items.length > 0 && (
          <ol className="grid gap-3">
            {items.map((step, index) => (
              <StepItem
                key={`${index}-${step.text}`}
                step={step}
                index={index + 1}
                programId={programId}
                programTable={programTable}
                sourcePage={sourcePage}
              />
            ))}
          </ol>
        )}
      {(notice || (repeated && !items.length && !contactAction)) &&
        <p className="mt-3 text-sm leading-relaxed text-grey-700">{CONFIRM_STEP}</p>}
      {/* 번호는 읽을 수 있게 남기고 같은 전화 연결은 고정 하단에만 둔다. */}
      {contactAction?.type === "phone" ? (
        <p className="mt-4 text-[15px] leading-relaxed text-grey-800">문의처 · {contactAction.display}</p>
      ) : contactAction && (
        <ContactButton
          action={contactAction}
          programId={programId}
          programTable={programTable}
          sourcePage={sourcePage}
        />
      )}
    </>
  );
}

export function ApplyActionDetail(props: Props) {
  // 과거 상품은 공유 주소와 기존 알림 정보를 유지하고 신청 동작만 차단합니다.
  const archived = props.kind === "loan" && props.title.startsWith("[과거 상품]");
  const consultation = props.kind === "loan" ? loanConsultation(props) : null;
  // 이 상품의 현재 주소와 예전 공유 주소에서만 관할 지점을 안내한다.
  const daeguId = "e103bcc9-9731-470a-af43-bc8282646fca";
  const showDaegu = props.kind === "loan" && !props.isClosed && props.source === "대구신용보증재단" &&
    (props.programId === daeguId || props.programId === "754656cd-a034-4016-a830-6719cdd86f75") &&
    props.sourceUrl === "https://www.keepioo.com/loan/" + daeguId + "/source";
  const model = buildApplyActionModel(archived ? { ...props, applyUrl: null, isClosed: true } : props);
  if (archived) model.summary.when = { text: "과거 상품 · 현재 신청 안내 없음", urgent: false };
  const programTable = props.kind === "welfare" ? "welfare_programs" : "loan_programs";
  // 신청 달력과 같은 마감일을 사용하고, 존재하지 않는 날짜는 예약에서 제외합니다.
  const end = props.applyEnd;
  const validEnd = end && /^\d{4}-\d{2}-\d{2}$/.test(end) && Number.isFinite(Date.parse(end))
    && new Date(end).toISOString().slice(0, 10) === end;
  const appFacts = {
    path: props.sourcePage,
    deadline: !props.isClosed && validEnd ? end : null,
    closed: props.isClosed,
    ...(!props.isClosed && validEnd && props.appClosesAt != null && props.appClosesAt > 0 ? { closesAt: props.appClosesAt } : {}),
    documents: appDocuments(props.guide?.sections, props.requiredDocuments),
  };
  return (
    <>
      <AdminReviewStatus checkedAt={props.reviewCheckedAt} reviewedAt={props.reviewReviewedAt} />
      <span hidden data-keepio-policy-facts={JSON.stringify(appFacts)} />
      {!archived && <Suspense fallback={null}>
        <ApplyAlimtalkIntent programId={props.programId} programType={props.kind} />
      </Suspense>}

      {model.chips.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {model.chips.map((chip) => (
            <span key={chip} className="inline-flex items-center rounded-full border border-blue-200 bg-white px-2.5 py-1 text-[13px] font-semibold text-blue-600">
              {chip}
            </span>
          ))}
        </div>
      )}

      <h1 className="mb-2 text-[28px] font-bold tracking-[-1px] text-grey-900 max-md:text-[24px]">
        {props.title}
      </h1>
      <p className="mb-5 text-[13px] font-medium text-grey-600">{model.sourceLine}</p>

      {props.isClosed && (
        <div className="mb-3 rounded-xl border border-red/30 bg-[#FFEEEE] px-4 py-3 text-[14px] font-medium leading-[1.6] text-red">
          이 공고는 신청이 마감됐습니다.
        </div>
      )}

      <ApplySummary
        model={model}
        programId={props.programId}
        programTable={programTable}
        sourcePage={props.sourcePage}
        documents={appFacts.documents}
        sourceUrl={props.sourceUrl}
      />

      {!archived && <VisitInfoTracker
        active={model.route === "visit"}
        className="mb-3 rounded-2xl border border-grey-200 bg-white p-5"
        programId={props.programId}
        programTable={programTable}
        sourcePage={props.sourcePage}
      >
        <ApplyHowSection
          how={model.summary.how}
          direct={model.route === "direct"}
          steps={model.steps}
          contactAction={model.contactAction}
          programId={props.programId}
          programTable={programTable}
          sourcePage={props.sourcePage}
        />
        {consultation && <ContactButton
          action={{ type: "phone", tel: consultation.tel, label: "전화 문의",
            display: consultation.label + " 상담 " + consultation.display }}
          programId={props.programId}
          programTable={programTable}
          sourcePage={props.sourcePage}
        />}
        {showDaegu && <DaeguBranchContact key={props.programId} programId={props.programId} sourcePage={props.sourcePage} />}
      </VisitInfoTracker>}

      <section className="mb-3 rounded-2xl border border-grey-200 bg-white p-5">
        <SectionTitle index={3}>믿을 수 있는 정보인가요?</SectionTitle>
        <p className="text-[15px] font-semibold leading-[1.6] text-grey-900">
          공식 출처: {model.trustSource}
          {model.legalBasis ? ` · 근거: ${model.legalBasis}` : ""}
        </p>
        <p className="mt-2 text-[14px] leading-[1.6] text-grey-600">
          최종 조건은 공식 공고에서 한 번 더 확인하세요.
        </p>
      </section>

      {props.guide && (
        <PolicyGuideBox guide={props.guide} tips={null} faq={null} checklist={null} hideReviewStamp />
      )}

      {props.signupViewer ? (
        <DetailSignupCardView audience={model.audience} viewer={props.signupViewer} />
      ) : (
        <DetailSignupCard
          audience={model.audience}
          programId={props.programId}
          programTable={programTable}
          sourcePage={props.sourcePage}
        />
      )}
      <CollapsedOriginal body={model.originalBody} />

      {!archived && <ApplyBottomBar
        programId={props.programId}
        programTable={programTable}
        sourcePage={props.sourcePage}
        primary={model.primary}
        secondary={model.secondary}
      />}
    </>
  );
}
