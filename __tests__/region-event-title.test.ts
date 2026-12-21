import { describe, expect, it } from "vitest";
import { extractRegionTags } from "@/lib/tags/taxonomy";

describe("공고 제목의 대전 지역 구분", () => {
  it.each([
    ["2027년 환경기술개발사업 신규과제 추진계획 공고", []],
    ["[경기] 친환경기술 지원사업", ["경기"]],
    ["환경기술 경기도 소재 업체 모집", ["경기"]],
    ["2027년 대한민국 수산대전 참여 유통업체 모집 공고", []],
    ["[강원] 2026년 지역 주도형 AI 대전환 수요기업 모집", ["강원"]],
    ["[충북] 소부장뿌리기술대전 참가기업 추가모집", ["충북"]],
    ["대전환경사업 지원", ["대전"]],
    ["대전광역시 AI 대전환 참여기업 모집", ["대전"]],
    ["[대전ㆍ세종] 중소기업 모집", ["대전", "세종"]],
    ["2026년 대전 웰컴 스테이 지원사업", ["대전"]],
    ["수산대전 참여 업체 중 대전시 소재 업체", ["대전"]],
  ] as const)("%s", (title, expected) => {
    expect(extractRegionTags(title).sort()).toEqual([...expected].sort());
  });
});


// 운영 공고처럼 통합 권역 표시와 시군 소재 조건을 함께 입력한다.
describe("기업마당 통합 권역과 실제 소재지", () => {
  it("시군 소재가 명시된 경우에만 제목의 통합 표시를 좁힌다", async () => {
    const { regionalText } = await import("@/lib/collectors/bizinfo");
    const title = "[전남광주] 해남군 수산대전";
    expect(extractRegionTags(regionalText(title, "해남군 소재 업체"))).toEqual(["전남"]);
    expect(regionalText(title, "광주와 전남 소재 업체")).toBe(title);
    expect(regionalText("[전남광주] 해남군과 광주시", "해남군 소재 업체")).toContain("광주시");
    expect(regionalText("[광주] 수산대전", "해남군 소재 업체")).toBe("[광주] 수산대전");
  });
});
