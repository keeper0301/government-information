"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ApplyClickTracker } from "@/components/analytics/apply-click-tracker";
import { PhoneClickLink } from "@/components/analytics/phone-click-link";
import { trackPolicyDetailEvent } from "@/lib/analytics/policy-detail-events";
import type { ApplyPrimary, ApplySecondary } from "@/lib/policy/apply-action-model";

type Props = {
  programId: string;
  programTable: "welfare_programs" | "loan_programs";
  sourcePage: string;
  primary: ApplyPrimary;
  secondary: ApplySecondary | null;
};

const secondaryClass = "inline-flex min-h-13 grow items-center justify-center rounded-xl border border-slate-400 bg-white px-3 py-2 text-base font-semibold text-slate-900 no-underline";
const primaryClass = "inline-flex min-h-13 min-w-0 flex-[3_1_9rem] items-center justify-center rounded-xl bg-[#1454b8] px-3 py-2 text-center text-base break-keep [overflow-wrap:anywhere] font-bold text-white no-underline";

export function ApplyBottomBar({ programId, programTable, sourcePage, primary, secondary }: Props) {
  const [pending, setPending] = useState(false);

  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = bar.current;
    if (!element) return;
    const previous = document.body.style.paddingBottom;
    // 버튼이 두 줄이 되거나 글자가 커져도 마지막 내용까지 스크롤할 수 있게 합니다.
    const reserveSpace = () => {
      document.body.style.paddingBottom = element.offsetHeight + "px";
    };
    reserveSpace();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reserveSpace);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      document.body.style.paddingBottom = previous;
    };
  }, []);

  async function startAlimtalk() {
    if (pending) return;
    setPending(true);
    // OAuth·로그인 이동보다 먼저. beacon 이라 리다이렉트 후에도 남는다.
    trackPolicyDetailEvent({
      eventType: "alimtalk_signup_click",
      programId,
      programTable,
      sourcePage,
    });
    const next = `${sourcePage}?intent=apply-alimtalk`;
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        window.location.assign(next);
        return;
      }
      const callbackUrl = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "kakao",
        options: { redirectTo: callbackUrl },
      });
      if (error) window.location.assign(`/login?next=${encodeURIComponent(next)}`);
    } catch {
      window.location.assign(`/login?next=${encodeURIComponent(next)}`);
    }
  }

  return (
    <div ref={bar} className="fixed inset-x-0 bottom-0 z-40 border-t border-grey-200 bg-white [body:has(button[aria-label^=챗봇])_&]:pr-24">
      <div className="mx-auto flex max-w-content flex-wrap items-stretch gap-2 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {secondary?.type === "phone" && (
          <PhoneClickLink
            programId={programId}
            programTable={programTable}
            sourcePage={sourcePage}
            href={secondary.tel}
            className={secondaryClass}
          >
            📞 전화 문의
          </PhoneClickLink>
        )}
        {secondary?.type === "source" && (
          <a href={secondary.href} target="_blank" rel="noopener noreferrer" className={secondaryClass}>
            출처 보기
          </a>
        )}
        {primary.type === "apply" && (
          <ApplyClickTracker
            programId={programId}
            programTable={programTable}
            sourcePage={sourcePage}
            href={primary.href}
            className={primaryClass}
          >
            {primary.label}
          </ApplyClickTracker>
        )}
        {primary.type === "source" && (
          <a href={primary.href} target="_blank" rel="noopener noreferrer" className={primaryClass}>
            {primary.label}
          </a>
        )}
        {primary.type === "alimtalk" && (
          <button type="button" onClick={startAlimtalk} disabled={pending} className={`${primaryClass} border-none disabled:opacity-60`}>
            {pending ? "연결 중..." : primary.label}
          </button>
        )}
      </div>
    </div>
  );
}
