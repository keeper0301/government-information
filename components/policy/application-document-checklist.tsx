"use client";

import { useState, useSyncExternalStore } from "react";

const changedEvent = "keepioo:application-documents-changed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(changedEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changedEvent, onChange);
  };
}

const emptySnapshot = () => "[]";

export function ApplicationDocumentChecklist({ policyPath, documents }: {
  policyPath: string;
  documents: string[];
}) {
  const storageKey = `keepioo:application-documents:${policyPath}`;
  const [temporary, setTemporary] = useState<string | null>(null);
  const saved = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(storageKey) ?? emptySnapshot(); }
    catch { return emptySnapshot(); }
  }, emptySnapshot);
  let checked: string[] = [];
  try {
    const values: unknown = JSON.parse(temporary ?? saved);
    if (Array.isArray(values)) checked = documents.filter(item => values.includes(item));
  } catch {
    // 저장 내용이 손상돼도 현재 서류는 표시합니다.
  }

  function toggle(document: string, completed: boolean) {
    const next = JSON.stringify(completed ? [...checked, document] : checked.filter(item => item !== document));
    try {
      localStorage.setItem(storageKey, next);
      setTemporary(null);
      window.dispatchEvent(new Event(changedEvent));
    } catch {
      setTemporary(next);
    }
  }

  return (
    <details className="mt-3 border-t border-grey-200 pt-3">
      <summary className="cursor-pointer py-2 text-sm font-semibold text-grey-900">
        준비 서류 체크리스트 <span className="ml-1 text-grey-600">{checked.length}/{documents.length} 완료</span>
      </summary>
      {temporary !== null && <p className="text-sm text-grey-600">이 환경에서는 체크 상태를 저장할 수 없습니다.</p>}
      <ul className="mt-2 grid gap-2">
        {documents.map(document => (
          <li key={document}>
            <label className="flex min-h-11 items-start gap-3 py-2 text-sm text-grey-800">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-blue-600"
                checked={checked.includes(document)} onChange={event => toggle(document, event.target.checked)} />
              <span>{document}</span>
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}
