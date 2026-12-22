"use client";

import Link from "next/link";
import { useState } from "react";
import { appAdvice } from "@/lib/app-advice";
import { outsideRentGuide, questionTopic } from "@/lib/app-question";

const rentPayment = "개인별 입금일은 키피오에서 조회할 수 없습니다. 선정 안내문에서 지급 일정을 확인하고, 입금이 늦어지면 신청한 시·군·구에 문의하세요.";
const rentScope = "검수된 안내는 전국 사업의 2026년 신규 모집에만 해당합니다. 지역이나 모집 연도가 다르면 해당 공고에서 신청 기간과 서류를 확인하세요.";

export function AppPolicyAdvice() {
  const [answer, setAnswer] = useState<Awaited<ReturnType<typeof appAdvice>>>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [asked, setAsked] = useState(false);

  async function ask(ai: boolean) {
    const topic = questionTopic(text);
    setNotice("");
    if (!topic) {
      setNotice("사업 이름을 하나씩 입력하거나 전체 정책에서 찾아보세요.");
      return;
    }
    if (topic.slug === "youth-rent-checklist-2026" && outsideRentGuide(text)) {
      setAnswer(null);
      setNotice(rentScope);
      return;
    }
    // 개인별 날짜를 모집 마감일이나 근로장려금 지급일로 대신하지 않습니다.
    if (topic.slug === "youth-rent-checklist-2026" && topic.kind === 7) {
      setAnswer(null);
      setNotice(rentPayment);
      return;
    }
    setBusy(true);
    setAsked(ai);
    try {
      const result = await appAdvice(topic.slug, topic.kind, ai);
      setAnswer(result);
      if (!result) setNotice("이 주제는 공개 검수가 끝난 안내가 없습니다.");
      else if (ai && !result.selected) setNotice("인공지능이 항목을 선택하지 못해 기존 검수 안내만 보여드립니다.");
    } catch {
      setNotice("안내를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally { setBusy(false); }
  }

  return <details className="mt-2 border-t border-grey-200 pt-3">
    <summary className="min-h-11 cursor-pointer font-semibold">공식 자료로 신청 준비 상담하기</summary>
    <p className="text-sm text-grey-700">개인정보는 입력하지 마세요. 질문은 휴대폰에서 분류하고 주제와 질문 유형만 조회합니다.</p>
    <form className="my-3 flex gap-2" onSubmit={event => { event.preventDefault(); void ask(false); }}>
      <input aria-label="정책 질문" placeholder="예: 청년 월세 서류는?" maxLength={180} required
        value={text} disabled={busy} className="min-w-0 flex-1 rounded-xl border border-grey-300 px-3"
        onChange={event => { setText(event.target.value); setAnswer(null); setNotice(""); }} />
      <button disabled={busy || !text.trim()} className="min-h-11 rounded-xl bg-blue-700 px-4 text-white">조회</button>
    </form>
    <p role="status" className="text-sm">{busy ? "공식 근거를 확인하고 있어요." : notice}</p>
    {notice === rentPayment && <a className="inline-block py-3 text-blue-700 underline"
      href="https://m.bokjiro.go.kr/ssis-tem/ssis-tem/twataa/wlfareInfo/moveTWAT52011M.do?wlfareInfoId=WLF00004661" target="_blank" rel="noopener noreferrer">복지로 청년월세 지원 안내 보기</a>}
    {notice === rentScope && <Link className="inline-block py-3 text-blue-700 underline" href="/welfare">전체 정책에서 공고 찾기</Link>}
    {answer && <div className="space-y-3 text-sm leading-relaxed">
      {answer.closed && <strong className="block text-amber-900">마감된 모집입니다. 아래 조건과 서류는 지난 회차 기준이며 다음 모집에서는 달라질 수 있습니다.</strong>}
      <strong className="block text-base">{answer.title}</strong>
      <p>{answer.answer}</p>
      {answer.aiAvailable && !asked && <button type="button" className="min-h-11 font-semibold text-blue-700"
        disabled={busy} onClick={() => void ask(true)}>재미나이로 관련 항목 찾기 · 로그인 시 상담 1회 사용</button>}
      {answer.related && !answer.selected && <div className="rounded-xl bg-blue-50 p-3">
        <strong>{answer.closed ? "지난 회차" : "검수한 안내"} · {answer.related.item}</strong>
        <p>{answer.related.fact}</p><p>{answer.related.interpretation}</p>
      </div>}
      {answer.selected && <div className="rounded-xl bg-blue-50 p-3">
        <strong>인공지능이 고른 확인 항목 · {answer.selected.item}</strong>
        <p>{answer.selected.fact}</p><p>{answer.selected.interpretation}</p>
      </div>}
      <p>{answer.slug === "geunjang-earned-income-tax-credit-check"
        ? "신청하려는 소득 귀속연도와 현재 접수 여부를 아래 국세청 원문에서 확인하세요."
        : "신청 자격과 현재 접수 여부는 담당 기관의 최신 공고에서 확인하세요."}</p>
      {answer.sources.map(source => <div key={source.url + source.title}>
        <a href={source.url} target="_blank" rel="noopener noreferrer"
        className="block py-2 text-blue-700 underline">{source.agency} · {source.title} ({source.checkedAt} 확인)</a>
        <p className="text-grey-700">{source.scope}</p>
      </div>)}
      <Link className="inline-block py-3 font-semibold text-blue-700" href={"/guides/" + answer.slug}>검수한 안내 전체 보기 →</Link>
    </div>}
  </details>;
}
