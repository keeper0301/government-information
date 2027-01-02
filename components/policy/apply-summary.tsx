import { ApplicationDocumentChecklist } from "@/components/policy/application-document-checklist";
import { ApplyClickTracker } from "@/components/analytics/apply-click-tracker";
import { isDeepLink, sanitizeApplyUrl } from "@/lib/utils/apply-url";
import { isLoanExcerpt, type ApplyActionModel } from "@/lib/policy/apply-action-model";

type Props = {
  model: ApplyActionModel;
  programId: string;
  programTable: "welfare_programs" | "loan_programs";
  sourcePage: string;
  documents: string[];
  sourceUrl: string | null;
};

// 첫 화면에 방문 경로 표시만 붙은 경우에도 개별 공고라고 안내하지 않는다.
function sourceLabel(source: string) {
  const url = new URL(source);
  if (isLoanExcerpt(url)) return "금융위 자료 보기";
  if (url.pathname === "/" && !url.hash &&
      Array.from(url.searchParams.keys()).every(key => key.startsWith("utm_"))) {
    return "기관 홈페이지 보기";
  }
  return isDeepLink(source) ? "공식 공고 보기" : "기관 안내 보기";
}

function LongValue({ label, value }: { label: string; value: string }) {
  return (
    <details className="group/long">
      <summary className="cursor-pointer list-none rounded-lg focus-visible:outline-2 focus-visible:outline-blue-700 [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="line-clamp-3 group-open/long:hidden">{value}</span>
        <span className="flex min-h-11 items-center text-sm text-blue-700">
          {label}
          <span className="ml-1 group-open/long:hidden">전체 보기</span>
          <span className="ml-1 hidden group-open/long:inline">접기</span>
        </span>
      </summary>
      <p className="whitespace-pre-line font-normal">{value}</p>
    </details>
  );
}

export function ApplySummary({ model, documents, sourceUrl, ...tracking }: Props) {
  const { summary, primary, secondary } = model;
  // 금액·자격 원문과 앱 변경 알림 기준은 건드리지 않고 표시만 바꾼다.
  const welfare = tracking.programTable === "welfare_programs";
  const combined = welfare && summary.who.length > 500 && summary.who === summary.amount;
  const rows = [
    { label: combined ? "지원 대상·내용" : "지원 대상", value: summary.who, fold: welfare },
    ...(combined ? [] : [{ label: "지원 내용", value: summary.amount, fold: welfare }]),
    { label: "신청 기간", value: summary.when.text, urgent: summary.when.urgent },
    { label: "신청 방법", value: summary.how },
  ];
  const source = sanitizeApplyUrl(sourceUrl) ??
    (primary.type === "source" ? primary.href : secondary?.type === "source" ? secondary.href : null);
  const actionClass = "mt-4 inline-flex min-h-12 items-center font-semibold text-blue-700 underline underline-offset-4";

  return (
    <section aria-labelledby="apply-summary-title" className="mb-3 rounded-2xl border border-grey-200 bg-white p-5">
      <h2 id="apply-summary-title" className="mb-4 text-lg font-bold text-grey-900">한 줄 요약</h2>
      <dl className="grid gap-3">
        {rows.map(({ label, value, urgent, fold }) => (
          <div key={label} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-3">
            <dt className="text-sm font-medium text-grey-600">{label}</dt>
            <dd className={`[overflow-wrap:anywhere] text-[15px] font-semibold leading-relaxed ${urgent ? "text-red" : "text-grey-900"}`}>
              {fold && value.length > 500 ? <LongValue label={label} value={value} /> : value}
            </dd>
          </div>
        ))}
      </dl>
      {primary.type === "apply" ? (
        <ApplyClickTracker {...tracking} href={primary.href} className={actionClass}>
          {primary.label}
        </ApplyClickTracker>
      ) : source && (
        <a href={source} target="_blank" rel="noopener noreferrer" className={actionClass}>
          {sourceLabel(source)}
        </a>
      )}
      {documents.length > 0 && (
        <ApplicationDocumentChecklist
          key={tracking.sourcePage}
          policyPath={tracking.sourcePage}
          documents={documents}
        />
      )}
    </section>
  );
}
