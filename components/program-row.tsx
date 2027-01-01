"use client";

import {
  HouseIcon, BriefcaseIcon, HeartIcon, MedicalIcon, CoinIcon, StoreIcon, ShieldCheckIcon,
} from "./icons";
import type { DisplayProgram } from "@/lib/programs";
import { currentDeadline, useDeadlineClock } from "@/components/policy/program-deadline";
import { cleanDescription } from "@/lib/utils";
import { MatchBadge } from "./personalization/MatchBadge";
import { EligibilityBadges } from "./personalization/EligibilityBadges";
import { BusinessMatchBadge } from "./personalization/BusinessMatchBadge";
import {
  evaluateBusinessMatch,
  type BusinessProfile,
} from "@/lib/eligibility/business-match";
import { trackEvent } from "@/lib/analytics/track-client";
import { rememberProgram, restoreProgram } from "./program-list-return";

const iconMap = {
  house: HouseIcon,
  briefcase: BriefcaseIcon,
  heart: HeartIcon,
  medical: MedicalIcon,
  coin: CoinIcon,
  store: StoreIcon,
  shield: ShieldCheckIcon,
};

// 아이콘 색상 — 토스 디자인 시스템(미니멀 모노톤) 패턴 채택.
// 카테고리별 색차보다 통일된 blue 톤 + 호버·액센트 인터랙션으로 시각 다양성 확보.
// 배경 bg-blue-50 + 아이콘 text-blue-600 단일 — 흰 카드 위 가독성·정돈감 우선.
// 색상 차별화 시 yellow 시인성 약함, red 가 D-day 와 의미 충돌 등 부작용 있어 통일.
const ICON_BG_CLASS = "bg-blue-50";
const ICON_TEXT_CLASS = "text-blue-600";

// 같은 기한을 모바일에서는 말로 풀고 큰 화면에서는 기존 약식으로 표시합니다.
function DdayLabel({ dday, label, mobile }: { dday: number | null; label: string; mobile: string }) {
  const color = dday === null ? "bg-grey-100 text-grey-600"
    : dday <= 7 ? "bg-[#FFEEEE] text-red" : "bg-blue-50 text-blue-600";
  return (
    <span className={`shrink-0 text-[12px] font-semibold px-2 py-0.5 rounded ${color}`}>
      {label === mobile ? label : (
        <>
          <span className="max-md:hidden">{label}</span>
          <span className="md:hidden">{mobile}</span>
        </>
      )}
    </span>
  );
}

function compactText(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength).replace(/[\s,.;:·-]+$/u, "")}…`;
}

export function ProgramRow({
  program,
  matched = false,
  businessProfile,
  trackingEventType,
  trackingSourcePage,
}: {
  program: DisplayProgram;
  matched?: boolean;
  // 자영업자 자격 진단 — 입력한 사용자만 prop 전달. 미입력 사용자는 undefined.
  businessProfile?: BusinessProfile | null;
  // Phase A click 분석 — recommend 결과 등에서 사용. 없으면 추적 X.
  trackingEventType?: "recommend_click" | "home_recommend_click";
  trackingSourcePage?: string;
}) {
  const Icon = iconMap[program.icon];
  // 마감 7일 이내면 좌측 액센트를 항상 빨강으로 — 긴박성 시각 신호.
  // 그 외엔 hover 시에만 blue 액센트 등장 (정적 상태 차분).
  const { isClosed, dday } = currentDeadline(program, useDeadlineClock(program.closesAt));
  const isUrgent = !isClosed && dday !== null && dday <= 7;
  // 마감일 누락과 제목에 명시된 상시 접수를 구분한다.
  const ongoing = !program.endDate && /(?:^|\s|\(|\[)상시\s*(?:모집|접수|신청)(?:\)|\])?\s*$/.test(program.title);
  const deadlineLabel = isClosed ? "마감됨" : dday !== null ? `D-${dday}`
    : program.awaitingQuarter ? "접수 예정" : ongoing ? "상시" : "신청 기간 미확인";

  // 자격 진단 — businessProfile 있을 때만 평가 (없으면 null → 배지 미노출)
  // server-side 평가라 React render 마다 호출되지만, evaluateBusinessMatch 는
  // 정규식 + 단순 비교라 1ms 미만. 큰 부담 X.
  const businessMatch = businessProfile
    ? evaluateBusinessMatch(
        `${program.title ?? ''} ${program.description ?? ''}`,
        businessProfile,
      )
    : null;

  const rawDescription =
    program.uniqueInsight?.split("\n")[0]?.trim() ||
    program.summaryShort ||
    cleanDescription(program.description);
  const visibleDescription = compactText(rawDescription, 150);
  const mobileDeadline = isClosed || dday === null ? deadlineLabel
    : dday === 0 ? "오늘 마감" : `마감 ${dday}일 전`;
  const ariaLabel = compactText(
    [
      program.title,
      mobileDeadline,
      matched ? "내 조건" : "",
      program.amount,
      visibleDescription,
      program.source,
    ].filter(Boolean).join(" · "),
    220,
  );

  // Phase A — trackingEventType 전달된 경우 click 시 자동 event 기록
  function onClick(event: React.MouseEvent<HTMLAnchorElement>) {
    rememberProgram(event);
    if (!trackingEventType) return;
    trackEvent({
      event_type: trackingEventType,
      program_id: program.id,
      program_table:
        program.type === "welfare" ? "welfare_programs" : "loan_programs",
      source_page: trackingSourcePage,
    });
  }

  return (
    <a
      href={`/${program.type}/${program.id}`}
      aria-label={ariaLabel}
      data-program-row ref={restoreProgram} onClick={onClick}
      className="group relative block py-6 max-md:py-4 -mx-4 px-4 rounded-2xl border-b border-grey-100 last:border-b-0 cursor-pointer no-underline text-inherit transition-all duration-150 hover:bg-grey-50 hover:translate-x-[1px]"
    >
      {/* 좌측 액센트 막대 — 평소 투명, hover 시 blue-500 등장.
          마감 임박(D-7 이내) 행은 항상 빨간 액센트로 긴박성 강조.
          inset 을 작게 두어 막대 길이를 최대화 (시각 강도 ↑). */}
      <span
        aria-hidden="true"
        className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full transition-opacity duration-150 ${
          isUrgent
            ? "bg-red opacity-100"
            : "bg-blue-500 opacity-0 group-hover:opacity-100"
        }`}
      />
      {/* 데스크톱: 아이콘 + 제목/설명 + 금액 가로 배치 */}
      <div className="flex items-center gap-4 max-md:flex-col max-md:items-stretch max-md:gap-2">
        <div
          className={`shrink-0 w-11 h-11 ${ICON_BG_CLASS} rounded-xl grid place-items-center transition-transform duration-150 group-hover:scale-105 max-md:hidden`}
        >
          <Icon className={`w-5 h-5 ${ICON_TEXT_CLASS}`} />
        </div>
        <div className="min-w-0 md:flex-1">
          {/* 모바일은 기한과 맞춤 표시를 먼저 보여 주고 제목에 전체 폭을 줍니다. */}
          <div className="flex items-center gap-2 mb-1 max-md:flex-col-reverse max-md:items-start">
            <div className="text-[17px] font-bold text-grey-900 tracking-[-0.3px] md:truncate transition-colors group-hover:text-blue-600 max-md:text-[16px] max-md:leading-snug max-md:line-clamp-3 max-md:wrap-anywhere">
              {program.title}
            </div>
            <div className="flex shrink-0 items-center gap-2 max-md:flex-wrap">
              {isClosed ? <span className="text-xs text-grey-600">{deadlineLabel}</span> : (
                <DdayLabel dday={dday} label={deadlineLabel} mobile={mobileDeadline} />
              )}
              {matched && <MatchBadge />}
            </div>
          </div>
          {/* 자격 배지 라인 — 자영업자 매칭이 가장 앞 (사용자 본인 자격 시그널이 가장 강함).
              두 컴포넌트 모두 데이터 없으면 null 반환 → empty:hidden 으로 wrap 자체 숨김. */}
          <div className="flex flex-wrap items-center gap-1 mt-1 mb-1 empty:hidden">
            <BusinessMatchBadge match={businessMatch} />
            <EligibilityBadges
              incomeTargetLevel={program.incomeTargetLevel}
              householdTargetTags={program.householdTargetTags}
            />
          </div>
          {/* 자체 해설, 요약, 원문 순서로 선택한 설명을 모바일에서 두 줄까지 표시합니다. */}
          <div className="text-[15px] text-grey-900 leading-[1.55] md:truncate max-md:line-clamp-2 max-md:wrap-anywhere">
            {program.uniqueInsight && (
              <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 mr-1.5 align-middle">
                keepioo 정리
              </span>
            )}
            {visibleDescription}
          </div>
        </div>
        {/* 좁은 화면에서 금액과 기관명은 공간이 부족하면 다음 줄로 넘깁니다. */}
        {(program.amount || program.source) && (
          <div className="flex items-center gap-2 max-md:flex-wrap md:shrink-0 md:text-right md:max-w-[240px] md:flex-col md:items-end md:gap-1">
            {program.amount && (
              <div className="text-[15px] font-bold text-grey-900 tracking-[-0.3px] md:truncate max-w-full max-md:wrap-anywhere">
                {program.amount}
              </div>
            )}
            {program.source && (
              <span className="text-[13px] md:text-[12px] font-medium text-grey-700 bg-grey-100 px-2 py-0.5 rounded-md md:truncate max-w-full max-md:wrap-anywhere max-md:ml-auto">
                {program.source}
              </span>
            )}
          </div>
        )}
      </div>
    </a>
  );
}
