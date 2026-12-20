"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ParentBenefit } from "./parent-benefit";
import Link from "next/link";
import { AppPolicyAdvice } from "./app-policy-advice";
import { choices, cleanPreferences, rankPolicies, type Preferences } from "@/lib/app-policy-match";
import { policyPool } from "@/lib/app-policy-pool";

// 같은 서울시 공고를 소개한 기사만 묶습니다. 저장 주소와 다음 회차는 그대로 둡니다.
const seoulCareReports = new Set([
  "277cd52a-1e3d-484b-9c3e-d2772f6b5e83",
  "2a1138b5-562e-4035-9128-a0fb391c37f4",
  "ef73d23e-1318-44a1-9880-8ead26bbb20f",
  "dba9dc2b-dd49-4324-9a09-49d652ce9a7d",
]);

const key = "keepioo:app-preferences:v1";

function readSaved(key: string) {
  try {
    const saved = localStorage.getItem(key);
    if (saved) return cleanPreferences(JSON.parse(saved));
    if (key.endsWith(":family")) return {};
    const [지역, 분야] = (localStorage.getItem("keepioo:policy-search-preference") ?? "").split("|");
    return cleanPreferences({ 지역, 분야 });
  } catch { return {}; }
}

export function AppPolicyHome() {
  const [family, switchProfile] = useState(false);
  const storage = family ? key + ":family" : key;
  return <>
    <div className="flex gap-2" role="group" aria-label="추천 대상">
      {["내 정책", "부모님·가족"].map((label, index) => <button key={label}
        aria-pressed={family === !!index} onClick={() => switchProfile(!!index)}
        className="min-h-11 rounded-xl px-4 font-semibold aria-pressed:bg-blue-700 aria-pressed:text-white">{label}</button>)}
    </div>
    <Profile key={storage} storage={storage} family={family} />
  </>;
}

function Profile({ storage, family }: { storage: string; family: boolean }) {
  const [prefs, setPrefs] = useState<Preferences>(() => readSaved(storage));
  const [editing, setEditing] = useState(!Object.keys(prefs).length);
  const [warning, setWarning] = useState("");
  const selected = Object.values(prefs);
  const panel = useRef<HTMLElement>(null);
  // 입력칸이 접히면서 브라우저가 바꾼 위치는 사용자 이동으로 보지 않습니다.
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  function requestReveal() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    for (const event of ["wheel", "touchmove", "keydown", "pointerdown"]) {
      window.addEventListener(event, () => controller.abort(), { signal: controller.signal, passive: true });
    }
  }
  const reveal = useCallback(() => {
    if (!pending.current || pending.current.signal.aborted || !panel.current) return;
    pending.current.abort();
    panel.current.focus({ preventScroll: true });
    panel.current.scrollIntoView?.({ block: "start", behavior: "instant" });
  }, []);
  useEffect(() => {
    if (editing) reveal();
  }, [editing, prefs, reveal]);
  function save(next: Preferences) {
    requestReveal();
    setPrefs(next);
    setEditing(!Object.keys(next).length);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setWarning("");
    } catch { setWarning("기기에 저장하지 못해 이번 화면에서만 적용됩니다."); }
  }

  return <section ref={panel} tabIndex={-1} aria-label="맞춤 정책" className={`${editing && selected.length ? "scroll-mt-32" : "scroll-mt-24"} mb-6 max-w-2xl rounded-3xl border border-blue-100 bg-white p-5 text-grey-900 shadow-sm`}>
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-xl font-bold">{family ? "가족 관심 정책" : "내 관심 정책"}</h2>
      {!!selected.length && <button className="min-h-11 text-sm text-blue-700" onClick={() => { requestReveal(); setEditing(!editing); }}>
        {editing ? "취소" : "조건 변경"}</button>}
    </div>
    {warning && <p role="status">{warning}</p>}
    {editing ? <form key={JSON.stringify(prefs)} onSubmit={event => {
      event.preventDefault();
      const next = cleanPreferences(Object.fromEntries(new FormData(event.currentTarget)));
      if (!Object.keys(next).length) return setWarning("관심 조건을 한 가지 이상 선택해 주세요.");
      save(next);
    }}>
      <p className="my-3 text-sm text-grey-700">관심 있는 조건만 골라 주세요. 지역과 분야로 정책을 불러오고 나머지는 이 기기에서만 비교해요.</p>
      <div className="grid grid-cols-2 gap-3">
        {Object.entries(choices).map(([label, options]) => <label key={label} className="text-sm font-semibold">{label}
          <select className="mt-1 min-h-12 w-full rounded-xl border border-grey-300 bg-white px-2 text-base font-normal" name={label} defaultValue={prefs[label] ?? ""}>
            <option value="">선택 안 함</option>
            {options.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>)}
      </div>
      <button className="mt-4 min-h-12 w-full rounded-xl bg-blue-700 font-semibold text-white">이 기기에 저장하고 추천 보기</button>
      {!!selected.length && <button type="button" className="min-h-11 text-sm underline" onClick={() => save({})}>추천 조건 지우기</button>}
    </form> : <Matches key={JSON.stringify(prefs)} prefs={prefs} onReady={reveal} />}
    <nav className="mt-3 flex flex-wrap gap-x-5 text-sm font-semibold text-blue-700">
      <Link className="inline-flex min-h-11 items-center" href="/welfare">전체 정책 찾기</Link>
      <Link className="inline-flex min-h-11 items-center" href="/news">정책뉴스</Link>
      <Link className="inline-flex min-h-11 items-center" href="/calendar">신청 일정</Link>
    </nav>
    <ParentBenefit />
    <AppPolicyAdvice />
  </section>;
}

function Matches({ prefs, onReady }: { prefs: Preferences; onReady: () => void }) {
  const [result, setResult] = useState<ReturnType<typeof rankPolicies> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (failed || result) onReady();
  }, [failed, result, onReady]);
  useEffect(() => {
    let active = true;
    policyPool(prefs.지역 ?? "", prefs.분야 ?? "").then(({ cards, today }) => {
      if (!active) return;
      // 같은 지역의 같은 제목은 한 번만 표시합니다. 신규 알림의 시간순 조회에는 영향을 주지 않습니다.
      const seen = new Set<string>();
      setResult(rankPolicies(cards, prefs, today).filter(({ card }) => {
        const area = card.region?.replace(/(도|시|군|구)청$/, "$1");
        const identity = seoulCareReports.has(card.id) ? "서울-자기돌봄비-2026-10"
          : JSON.stringify([area, card.title.trim(), card.apply_end]);
        if (seen.has(identity)) return false;
        seen.add(identity);
        return true;
      }).slice(0, 3));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [prefs, attempt]);

  if (failed) return <button className="min-h-12 text-blue-700" onClick={() => {
    setFailed(false);
    retry(n => n + 1);
  }}>추천을 불러오지 못했어요. 다시 시도</button>;
  if (!result) return <p role="status">관심 조건과 관련된 정책을 찾고 있어요.</p>;
  if (!result.length) return <p role="status">최근 자료에서 일치하는 정책을 찾지 못했어요. 조건을 바꿔 보세요.</p>;
  return <>
    <p className="mb-3 text-sm text-grey-700">최근 등록된 정책 중 관련 항목입니다. 신청 자격과 접수 여부는 공고에서 확인하세요.</p>
    {result.map(({ card, reasons, schedule }) => <Link key={card.id} href={"/welfare/" + card.id} prefetch={false}
      className="block border-t border-grey-200 py-3 no-underline">
      <span className="text-sm font-medium text-blue-700">{reasons.join(" · ")}</span>
      <strong className="my-1 block text-base text-grey-900">{card.title}</strong>
      <span className="text-sm text-grey-600">{card.region || "지역 확인 필요"} · {schedule}</span>
    </Link>)}
  </>;
}
