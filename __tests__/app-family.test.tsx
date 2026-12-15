import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AppPolicyHome } from "@/components/app-policy-home";
import { parentEstimate } from "@/components/parent-benefit";
import { appDocuments } from "@/lib/app-documents";
import { policyPool } from "@/lib/app-policy-pool";

vi.mock("@/lib/app-policy-pool", () => ({ policyPool: vi.fn(async () => ({ cards: [], today: "2026-12-15" })) }));
it("월령 경계와 돌봄 방식에 따라 현금 추정 범위를 제한한다", () => {
  for (const month of ["0", "11"]) expect(parentEstimate(month, "가정")).toContain("100만 원");
  for (const month of ["12", "23"]) expect(parentEstimate(month, "가정")).toContain("50만 원");
  for (const month of ["24", "-1", "", "1.2"]) expect(parentEstimate(month, "가정")).not.toContain("만 원");
  for (const care of ["이용", "모름", ""]) expect(parentEstimate("4", care)).not.toContain("만 원");
});
it("검수 문구 우선, 선택 조건 유지, 누락 방지", () => {
  expect(appDocuments([{label:"제출 서류",text:"등본"}],"초본")).toEqual(["등본"]);
  expect(appDocuments(undefined,"신청서\n- 등본 또는 초본\n신청서")).toEqual(["신청서","등본 또는 초본"]);
  expect(appDocuments(undefined,"해당 없음")).toEqual([]);
  expect(appDocuments(undefined,"가".repeat(241))[0]).toContain("원문");
});
it("가족 저장 후 본인 조건이 보존되고 민감 조건은 요청에서 제외된다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const key = "keepioo:app-preferences:v1";
  localStorage.setItem(key, JSON.stringify({지역:"서울"}));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<AppPolicyHome />));
    await act(async () => host.querySelectorAll("button")[1].click());
    host.querySelector<HTMLSelectElement>('[name="지역"]')!.value = "강원";
    host.querySelector<HTMLSelectElement>('[name="나이대"]')!.value = "노년";
    await act(async () => host.querySelector("form")!.requestSubmit());
    expect(policyPool).toHaveBeenLastCalledWith("강원", "");
    expect(JSON.parse(localStorage.getItem(key + ":family")!)).toEqual({지역:"강원",나이대:"노년"});
    await act(async () => host.querySelector("button")!.click());
    expect(policyPool).toHaveBeenLastCalledWith("서울", "");
  } finally { act(() => root.unmount()); host.remove(); localStorage.clear(); vi.unstubAllGlobals(); }
});
