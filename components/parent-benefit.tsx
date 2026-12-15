"use client";

import { useState } from "react";

// 아이 한 명의 월령만 사용하며 다른 지원금은 더하지 않습니다.
export function parentEstimate(months: string, care: string) {
  if (!/^(0|[1-9]\d?)$/.test(months) || !care) return "";
  const age = Number(months);
  if (age >= 24) return "24개월 이상은 부모급여 계산 대상에서 제외됩니다.";
  if (care !== "가정") return "보육료나 종일제 돌봄 이용 시 이용권과 현금 지급액이 달라져 계산에서 제외합니다.";
  return age < 12 ? "0~11개월 · 월 100만 원" : "12~23개월 · 월 50만 원";
}

export function ParentBenefit() {
  const [months, changeMonths] = useState("");
  const [care, changeCare] = useState("");
  return <details className="mt-3 border-t border-grey-200 pt-3">
    <summary className="min-h-11 cursor-pointer font-semibold">부모급여 예상액 계산하기</summary>
    <p className="text-sm">아이 한 명 기준입니다. 입력값은 저장하거나 전송하지 않습니다.</p>
    <label className="my-3 block">태어난 지 몇 개월인가요?
      <input className="mt-1 block min-h-12 w-full rounded-xl border px-3" inputMode="numeric"
        placeholder="예) 8" value={months} onChange={e => changeMonths(e.target.value)} />
    </label>
    <fieldset><legend>보육료 또는 종일제 돌봄 이용권을 쓰나요?</legend>
      {["가정", "이용", "모름"].map((value, index) => <label key={value} className="mr-4 inline-flex min-h-11 items-center gap-1">
        <input type="radio" name="돌봄방식" checked={care === value} onChange={() => changeCare(value)} />
        {["아니요", "예", "모르겠어요"][index]}
      </label>)}
    </fieldset>
    <p role="status" className="font-semibold text-blue-700">{parentEstimate(months, care) ||
      (months && !/^(0|[1-9]\d?)$/.test(months) ? "개월 수는 0~99 사이 숫자로 입력해 주세요." : "")}</p>
    <p className="text-sm">2026년 3월 기준 예상액입니다. 실제 지급 여부는 주민센터에서 확인하세요.</p>
    <a className="inline-flex min-h-11 items-center underline" href="https://www.mohw.go.kr/menu.es?mid=a10711030600"
      target="_blank" rel="noopener noreferrer">보건복지부 지급 기준 보기</a>
  </details>;
}
