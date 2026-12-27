import { createClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import { AGE_SLUGS, getAgeCategory, getAgeCounts, loadAgePrograms } from "@/lib/age-targeting";

const send = vi.fn();
const db = createClient("https://age-unit.invalid", "test", {
  auth: { persistSession: false }, global: { fetch: send },
});
afterEach(() => { vi.useRealTimers(); send.mockReset(); });

it("기존 주소 다섯 개를 유지하고 알려지지 않은 주소는 거절한다", () => {
  expect(AGE_SLUGS).toEqual(["youth", "middle", "senior", "parent", "student"]);
  for (const slug of AGE_SLUGS) expect(getAgeCategory(slug)?.slug).toBe(slug);
  for (const slug of ["unknown", "toString", "__proto__"]) expect(getAgeCategory(slug)).toBeNull();
});

it("신청 대상과 취약계층 사업을 하는 기업을 구별한다", async () => {
  send.mockResolvedValueOnce(new Response(JSON.stringify([
    { id: "회사", source_code: "kstartup", title: "창업공간 입주기업", target: "노인 지원 활동을 하는 기업" },
    { id: "시설", title: "편의시설 개선", target: "장애인·노인·임산부 등의 편의시설 설치를 원하는 분" },
    { id: "당사자", title: "노인 생신 축하금", target: "기초생활수급자" },
  ])));
  const result = await loadAgePrograms(db, "welfare_programs", "senior");
  expect(result.map(row => row.id)).toEqual(["당사자"]);
});

it("서로 다른 학생 자격과 외국인 유학생 예외 문구를 구분한다", async () => {
  send.mockResolvedValueOnce(new Response(JSON.stringify([
    { id: "예외", source_code: "kstartup", title: "창업팀 모집", target: "외국인 유학생 창업자는 연령제한 제외" },
    { id: "포함", source_code: "kstartup", title: "창업팀 모집", target: "관내 대학 재학생" },
  ])));
  const rows = await loadAgePrograms(db, "welfare_programs", "student");
  expect(rows.map(row => row.id)).toEqual(["포함"]);
});

it("시간 마감과 공식 조기 마감은 목록과 검색 제출 건수에서 똑같이 제외한다", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-06-01T09:01:00Z"));
  send.mockImplementation(async () => new Response(JSON.stringify([
    { id: "종료", apply_end: "2027-06-01", apply_method: "접수 마감 6월 1일 18시" },
    { id: "d54ff922-f26b-44e1-bd61-36b5337d0d74", source_code: "bizinfo", source_id: "PBLN_000000000122526" },
    { id: "진행", apply_end: "2027-06-01" },
  ])));
  expect((await loadAgePrograms(db, "welfare_programs", "youth")).map(row => row.id)).toEqual(["진행"]);
  expect((await getAgeCounts(db, "welfare_programs")).get("youth")).toBe(1);
  expect(new URL(send.mock.calls[0][0]).searchParams.get("or")).toContain("nttNo=807649");
});

it("한국 자정에 날짜를 바꾸고 대출에 복지 전용 분기 조건을 붙이지 않는다", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-04-01T15:00:00Z"));
  send.mockImplementation(async () => new Response("[]"));
  const counts = await getAgeCounts(db, "loan_programs");
  expect([...counts.values()]).toEqual([0, 0, 0, 0, 0]);
  for (const [url] of send.mock.calls) {
    const p = new URL(url).searchParams;
    expect(p.get("or")).toBe("(apply_end.gte.2027-04-02,apply_end.is.null)");
    expect(p.get("select")).not.toBe("*");
    expect(p.get("limit")).toBe("50");
  }
});
