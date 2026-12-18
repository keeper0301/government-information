import { localReview } from "@/lib/collectors/local-welfare-review";
import { expect, it, vi } from "vitest";
import { checkDetail, checkIdentity, readOfficial } from "@/lib/collectors/local-welfare-source";

const id = "WLF00001882";
const title = "재가노인 식사배달사업";
const region = "경상남도 의령군";
const sourceUrl = "https://www.bokjiro.go.kr/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do?wlfareInfoId=" + id + "&wlfareInfoReldBztpCd=02";
const item = { sourceId: id, title: title + " (" + region + ")", region, sourceUrl };
const source = {
  wlfareInfoId: id, wlfareInfoReldBztpCd: "02", wlfareInfoNm: title, addr: region,
  bizChrDeptNm: region + " 주민생활지원과", wlfareSprtBnftCn: "한 끼 6,500원",
  aplyMtdDc: "주소지 동주민센터로 신청", aplyMtdDcdnm: "방문",
};

it("정확한 번호와 관할, 사업명만 허용한다", () => {
  expect(checkIdentity(item, source)).toBeNull();
  expect(checkIdentity(item, { ...source, addr: "부산광역시 강서구" })).toBeTruthy();
  expect(checkIdentity(item, { ...source, wlfareInfoId: "WLF00000001" })).toBeTruthy();
  expect(checkIdentity(item, { ...source, wlfareInfoNm: "다른 사업" })).toBeTruthy();
  expect(checkIdentity(item, { ...source, addr: "", bizChrDeptNm: "" })).toBeTruthy();
});

it("비슷한 주소와 다른 사업번호는 요청 전에 차단한다", async () => {
  const get = vi.fn();
  for (const url of [sourceUrl.replace(".kr/", ".kr.example/"), sourceUrl.replace(id, "WLF00005689"),
    sourceUrl + "&wlfareInfoId=WLF00000001", "http://localhost/"]) {
    await expect(readOfficial({ ...item, sourceUrl: url }, get)).rejects.toThrow();
  }
  expect(get).not.toHaveBeenCalled();
});

it("복지로 본문이 없으면 통과시키지 않는다", async () => {
  const html = JSON.stringify(JSON.stringify(source)).slice(1, -1);
  expect(await readOfficial(item, async () => new Response(html))).toEqual(source);
  await expect(readOfficial(item, async () => new Response("<html></html>"))).rejects.toThrow();
});

it("남은 옛 단가와 무신청 안내를 각각 검출한다", () => {
  expect(checkDetail("1일 1식 5,000원", source)).toBeTruthy();
  expect(checkDetail("직접 지원(별도 신청사항 없음)", source)).toBeTruthy();
  expect(checkDetail("한 끼 6500원, 방문 신청", source)).toBeNull();
  expect(checkDetail("한 끼 6,500원, 1식 5,000원", source)).toBeTruthy();
});



it.each([
  ["지원 금액 충돌", { detailed_content: "한 끼 5,000원", benefits: "한 끼 6,500원" }],
  ["신청 절차 충돌", { detailed_content: "별도 신청사항 없음", apply_method: "방문 신청" }],
  ["교정된 원문", { source_url: "https://www.elis.go.kr/alrpop/alrDtlsPop" }],
])("기존 기록에서 %s 상태이면 교정한 자료를 보호한다", async (reason, saved) => {
  const row = { source_id: id, title: item.title, region, source_url: sourceUrl, ...saved };
  const chain = {
    select: () => chain, eq: () => chain,
    in: async (field: string) => ({ data: field === "source_id" ? [row] : [] }),
  };
  const guard = localReview({ from: () => chain } as never);
  expect(await guard.review([{ ...item, table: "welfare", sourceCode: "local-welfare", source: region }])).toEqual([]);
  expect(guard.report()).toContain(reason);
});

it("같은 지역과 제목의 다른 번호는 별도 신규 사업으로 바로 넣지 않는다", async () => {
  const chain = {
    select: () => chain, eq: () => chain,
    in: async (field: string) => ({ data: field === "title" ? [{ title: item.title, serv_id: "WLF00005689" }] : [] }),
  };
  const guard = localReview({ from: () => chain } as never);
  expect(await guard.review([{ ...item, table: "welfare", sourceCode: "local-welfare", source: region }])).toEqual([]);
  expect(guard.report()).toContain("다른 번호");
});

it("담당 부서가 다른 시도이면 같은 이름의 구도 차단한다", () => {
  expect(checkIdentity({ ...item, title: title + " (서울특별시 강서구)", region: "서울특별시 강서구" },
    { ...source, addr: "서울특별시 강서구", bizChrDeptNm: "부산광역시 강서구 복지과" })).toBeTruthy();
});

it("사업번호와 제목이 같아도 가구당 기준과 지급 단가를 서로 대체하지 않는다", () => {
  expect(checkDetail("한 끼 5000원", { ...source, wlfareSprtBnftCn: "한 끼 6,500원, 교통비 5,000원" })).toBeTruthy();
});

it.each(["경기도", "울산광역시"])("목록의 %s와 상세 주소 및 담당 교육청이 함께 일치하면 허용한다", province => {
  const office = province + "교육청";
  const row = { ...item, title, region: province };
  const detail = { ...source, addr: province + " " + office, bizChrDeptNm: office + " 교육국" };
  expect(checkIdentity(row, detail)).toBeNull();
  expect(checkIdentity(row, { ...detail, wlfareInfoNm: "다른 사업" })).toBe("사업명 불일치");
  expect(checkIdentity(row, { ...detail, wlfareInfoId: "WLF00000001" })).toBe("번호 불일치");
});

it.each([
  ["경기도", "경기도 경기도교육청", "울산광역시교육청 교육국"],
  ["경기도", "경기도 경기도교육청", "경기도교육청소년센터"],
  ["경기도", "경기도 경기도교육청", ""],
  ["경기도", " ", "경기도교육청 교육국"],
  ["경기도", "경기도 수원시교육청", "경기도교육청 교육국"],
  ["전남광주통합특별시", " 광주광역시교육청", "광주광역시교육청 교육국"],
  ["경기도 수원시", "경기도 수원시 경기도 수원시교육청", "경기도 수원시교육청 교육국"],
])("관할 근거가 부족한 교육청은 보류한다 %s %s %s", (province, addr, bizChrDeptNm) => {
  expect(checkIdentity({ ...item, title, region: province }, { ...source, addr, bizChrDeptNm })).toBeTruthy();
});
