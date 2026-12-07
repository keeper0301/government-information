import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ApplicationDocumentChecklist } from "@/components/policy/application-document-checklist";

it("정책별로 체크 상태를 복원하고 현재 안내에서 빠진 서류를 제외한다", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const path = "/welfare/test-checklist";
  const key = `keepioo:application-documents:${path}`;
  const root = createRoot(host);
  try {
    localStorage.setItem(key, JSON.stringify(["신청서", "이전 공고 서류"]));
    act(() => root.render(<ApplicationDocumentChecklist policyPath={path} documents={["신청서", "동의서"]} />));
    const inputs = host.querySelectorAll("input");
    expect([...inputs].map(input => input.checked)).toEqual([true, false]);
    expect(host.textContent).toContain("1/2 완료");
    act(() => inputs[1].click());
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(["신청서", "동의서"]);
    act(() => root.render(<ApplicationDocumentChecklist policyPath="/loan/test-checklist" documents={["신청서", "동의서"]} />));
    expect([...host.querySelectorAll("input")].map(input => input.checked)).toEqual([false, false]);
    act(() => root.render(<ApplicationDocumentChecklist policyPath={path} documents={["신청서", "동의서"]} />));
    expect([...host.querySelectorAll("input")].map(input => input.checked)).toEqual([true, true]);
  } finally {
    act(() => root.unmount());
    host.remove();
    localStorage.removeItem(key);
    vi.unstubAllGlobals();
  }
});
