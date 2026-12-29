import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { AppPolicyHome } from "@/components/app-policy-home";
import { cleanPreferences, rankPolicies, type PolicyCard } from "@/lib/app-policy-match";
import { policyPool } from "@/lib/app-policy-pool";

vi.mock("@/lib/app-policy-pool", () => ({ policyPool: vi.fn() }));
const card: PolicyCard = {
  id: "one", title: "청년 주거 지원", region: "서울", category: "주거", apply_end: "2026-12-18",
  age_tags: ["청년"], occupation_tags: ["직장인"], household_tags: null,
  household_target_tags: ["single_parent"], income_target_level: "mid_low",
};
const today = "2026-12-15";
it("조건 수와 마감일이 같을 때만 선택 지역을 전국보다 앞에 둔다", () => {
  const national = { ...card, region: "전국", id: "national" };
  const prefs = { 지역: "서울", 직업: "직장인" };
  const first = (next: typeof national) => rankPolicies([next, card], prefs, today)[0].card.id;
  expect(first(national)).toBe(card.id);
  expect(first({ ...national, apply_end: "2026-12-16" })).toBe("national");
  expect(rankPolicies([national, card], { 직업: "직장인" }, today)[0].card.id).toBe("national");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
});

it("잘못된 지역·직업과 임의 입력을 제외한다", () => {
  expect(cleanPreferences({ 지역: "서울,부산", 직업: "기타", 비고: 1, 분야: "교육" })).toEqual({ 분야: "교육" });
  expect(cleanPreferences(null)).toEqual({});
});

it("오늘 마감은 유지하고 지난 정책과 무관한 주제를 뺀다", () => {
  const cards = [card, { ...card, apply_end: today }, { ...card, apply_end: "2026-12-14" },
    { ...card, age_tags: null }];
  expect(rankPolicies(cards, { 나이대: "청년" }, today).map(item => item.card.apply_end)).toEqual([today, card.apply_end]);
});

it("지역, 직업, 한부모, 소득 분류를 추천 근거로 사용한다", () => {
  const prefs = { 지역: "서울", 직업: "직장인", 가구: "한부모", "소득 조건": "차상위" };
  const ranked = rankPolicies([{ ...card, region: "전국", occupation_tags: [] }, card], prefs, today);
  expect(ranked[0].reasons).toEqual(["서울", "직장인", "한부모", "소득 조건"]);
  expect(ranked[1].reasons).toContain("전국");
});

it("이전 지역·분야를 복원하고 개인 조건은 서버 요청에서 빼며 삭제 후 입력칸을 비운다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(policyPool).mockResolvedValue({ cards: [{ ...card, created_at: "2026-12-14" }], today });
  localStorage.setItem("keepioo:policy-search-preference", "서울|주거");
  const host = document.createElement("div");
  const root = createRoot(host);
  const click = async (text: string) => {
    const button = [...host.querySelectorAll("button")].find(b => b.textContent === text)!;
    await act(async () => button.click());
  };
  document.body.append(host);
  try {
    await act(async () => root.render(<AppPolicyHome />));
    expect(host.textContent).toContain(card.title);
    const panel = host.querySelector<HTMLElement>('section[aria-label="맞춤 정책"]')!;
    const show = vi.fn();
    panel.scrollIntoView = show;
    expect(document.activeElement).not.toBe(panel);
    await click("조건 변경");
    expect(show).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(panel);
    host.querySelector<HTMLSelectElement>('[name="가구"]')!.value = "한부모";
    await click("이 기기에 저장하고 추천 보기");
    expect(show).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenLastCalledWith({ block: "start", behavior: "instant" });
    expect(policyPool).toHaveBeenLastCalledWith("서울", "주거");
    expect(host.textContent).toContain("한부모");
    await click("조건 변경");
    const before = show.mock.calls.length;
    await click("추천 조건 지우기");
    expect(show).toHaveBeenCalledTimes(before + 1);
    expect([...host.querySelectorAll("select")].every(field => !field.value)).toBe(true);
    expect(localStorage.getItem("keepioo:app-preferences:v1")).toBe("{}");
  } finally { act(() => root.unmount()); host.remove(); }
});

it("광주광역시 추천에 경기도 광주시, 불명확한 지역, 다른 분야를 섞지 않는다", () => {
  const cards = ["경기도 광주시", "광주광역시 북구", "광주시", "전남 순천시", "전국", null]
    .map(region => ({ ...card, region }));
  const ranked = rankPolicies([...cards, { ...card, region: "전국", category: "생계" }],
    { 지역: "전남광주통합특별시", 분야: "주거" }, today);
  expect(ranked.map(row => row.card.region)).toEqual(["광주광역시 북구", "전남 순천시", "전국"]);
});

it("대학생 추천에서 참여기업과 무관한 학교 공고를 제외하고 기관명 중복을 합친다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const entries = [
    ["대학생 직장체험 참여 기업체 모집", "강원", "중소기업"],
    ["초등학교 입학 축하금", "제주", ""],
    ["경기도 대학생 드림링크 직무실습", "경기도", "대학생"],
    ["경기도 대학생 드림링크 직무실습", "경기도청", "대학생"],
    ["대학생 학자금 대출이자 지원(경기도)", "경기도", ""],
    ["정읍시 전입대학생 주거비용 지원사업 (전북특별자치도 정읍시)", "전북특별자치도 정읍시", ""],
  ].map(([title, region, target], i) => ({ ...card, id: String(i), title, region, target,
    occupation_tags: ["대학생"], created_at: today }));
  vi.mocked(policyPool).mockResolvedValue({ cards: entries, today });
  localStorage.setItem("keepioo:app-preferences:v1", JSON.stringify({ 직업: "대학생" }));
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<AppPolicyHome />));
    expect([...host.querySelectorAll('a[href^="/welfare/"] strong')].map(el => el.textContent))
      .toEqual(["경기도 대학생 드림링크 직무실습", "대학생 학자금 대출이자 지원(경기도)", "정읍시 전입대학생 주거비용 지원사업 (전북특별자치도 정읍시)"]);
    expect(rankPolicies(entries, { 지역: "강원", 직업: "대학생" }, today)).toHaveLength(0);
  } finally { act(() => root.unmount()); }
});

it("접수 시작 전에는 시작일과 마감일을 함께 안내한다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const upcoming = { ...card, apply_start: "2026-12-16", created_at: today };
  vi.mocked(policyPool).mockResolvedValue({ cards: [upcoming], today });
  localStorage.setItem("keepioo:app-preferences:v1", JSON.stringify({ 지역: "서울" }));
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<AppPolicyHome />));
    expect(host.textContent).toContain("접수 예정 2026-12-16 · 마감 2026-12-18");
  } finally { act(() => root.unmount()); }
});

it.each(["자동", "wheel", "touchmove", "keydown"])("결과가 늦을 때 화면 이동 원인을 구분한다 %s", async input => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("scrollY", 100);
  let finish!: () => void;
  vi.mocked(policyPool).mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ cards: [], today });
  }));
  const host = document.createElement("div");
  const root = createRoot(host);
  document.body.append(host);
  try {
    await act(async () => root.render(<AppPolicyHome />));
    const panel = host.querySelector<HTMLElement>('section[aria-label="맞춤 정책"]')!;
    const show = vi.fn();
    panel.scrollIntoView = show;
    host.querySelector<HTMLSelectElement>('[name="지역"]')!.value = "서울";
    await act(async () => host.querySelector("form")!.requestSubmit());
    if (input !== "자동") window.dispatchEvent(new Event(input));
    vi.stubGlobal("scrollY", 500);
    await act(async () => finish());
    expect(panel.textContent).toContain("일치하는 정책을 찾지 못했어요");
    expect(show).toHaveBeenCalledTimes(input === "자동" ? 1 : 0);
    expect(document.activeElement === panel).toBe(input === "자동");
  } finally { act(() => root.unmount()); host.remove(); }
});

it("두 번째 시도도 추천하되 경기도 광주시를 광주광역시로 보지 않는다", () => {
  const cards = [{ ...card, region: "경기도 광주시, 울산광역시 남구" }];
  expect(rankPolicies(cards, { 지역: "울산" }, today)).toHaveLength(1);
  expect(rankPolicies(cards, { 지역: "경기" }, today)).toHaveLength(1);
  expect(rankPolicies(cards, { 지역: "전남광주통합특별시" }, today)).toHaveLength(0);
  expect(rankPolicies([{ ...card, region: "광주시,광주광역시 북구" }],
    { 지역: "전남광주통합특별시" }, today)).toHaveLength(1);
});

it("청년기업용 공고를 개인의 연령만으로 추천하지 않는다", () => {
  const firm = { ...card, title: "식품 개발 기술지원", target: "중소기업", occupation_tags: ["자영업자"] };
  expect(rankPolicies([firm], { 나이대: "청년", 지역: "경기" }, today)).toHaveLength(0);
  expect(rankPolicies([firm], { 나이대: "청년", 지역: "서울" }, today)).toHaveLength(0);
  expect(rankPolicies([firm], { 나이대: "청년", 직업: "자영업자" }, today)[0].reasons).toEqual(["자영업자"]);
  expect(rankPolicies([firm], { 지역: "서울" }, today)).toHaveLength(1);
  expect(rankPolicies([card], { 나이대: "청년" }, today)).toHaveLength(1);
});

it("서울 자기돌봄비 네 보도를 합치고 다른 회차는 보존한다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const ids = [
    "277cd52a-1e3d-484b-9c3e-d2772f6b5e83",
    "2a1138b5-562e-4035-9128-a0fb391c37f4",
    "ef73d23e-1318-44a1-9880-8ead26bbb20f",
    "dba9dc2b-dd49-4324-9a09-49d652ce9a7d",
    "other", "another",
  ];
  const cards = ids.map((id, i) => ({ ...card, id, title: ["서울시 가족돌봄청소년·청년 '자기돌봄비' 지원",
    "자기돌봄비 지원", "서울형 자기돌봄비", "서울시 '자기돌봄' 200만원", "다른 청년 사업", "다음 회차 자기돌봄비"][i],
    region: "서울특별시", apply_end: null, created_at: today }));
  vi.mocked(policyPool).mockResolvedValue({ cards, today });
  localStorage.setItem("keepioo:app-preferences:v1", JSON.stringify({ 나이대: "청년" }));
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<AppPolicyHome />));
    expect([...host.querySelectorAll("a[href^='/welfare/']")].map(a => a.getAttribute("href")))
      .toEqual([ids[0], ids[4], ids[5]].map(id => "/welfare/" + id));
  } finally { await act(async () => root.unmount()); }
});
it("추천은 마감 순간부터 제외하고 시각 미확인 공고는 유지한다", () => {
  const end = card.apply_end!, closesAt = Date.parse(end + "T17:00:00+09:00");
  const count = () => rankPolicies([{...card, closesAt}, card], {지역:"서울"}, end).length;
  vi.useFakeTimers().setSystemTime(closesAt - 1);
  try { expect(count()).toBe(2); vi.setSystemTime(closesAt); expect(count()).toBe(1); }
  finally { vi.useRealTimers(); }
});
