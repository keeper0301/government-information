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

it("사업 예산은 개인 지원액과 분리하고 같은 줄의 지급액 오류도 검출한다", () => {
  const voucher = { ...source, wlfareSprtBnftCn: "연 30만원 지급" };
  const budget = "❍ 예    산 : 400,000천원";
  expect(checkDetail("1인당 연 30만원 지원\n" + budget, voucher)).toBeNull();
  expect(checkDetail(budget + " 1인당 40만원", voucher)).toBe("지원 금액 충돌");
  expect(checkDetail("지원액 40만원", { ...voucher, wlfareSprtBnftCn: "연 30만원, 총예산: 40만원" }))
    .toBe("지원 금액 충돌");
  expect(checkDetail("1인당 40만원", { ...voucher, wlfareSprtBnftCn: budget })).toBeTruthy();
  expect(checkDetail("예산 범위 내 40만원", voucher)).toBe("지원 금액 충돌");
  expect(checkDetail("1인당 지원예산: 40만원", voucher)).toBe("지원 금액 충돌");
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

it("주소가 공백인 검수 사업은 담당 부서와 원문 근거가 일치해야 한다", () => {
  const row = {sourceId:"WLF00006766",region:"전북특별자치도",title:"외국인 자녀 보육료 지원"};
  const detail = {...source,wlfareInfoId:row.sourceId,wlfareInfoNm:row.title,addr:" ",
    bizChrDeptNm:"전북특별자치도 복지여성보건국 사회복지정책과",wlfareSprtTrgtCn:"전북특별자치도내 어린이집을 이용하는 외국인 영유아"};
  expect(checkIdentity(row,detail)).toBeNull();
  for (const change of [{addr:"정읍시"},{bizChrDeptNm:"전북특별자치도 정읍시 복지과"},{wlfareSprtTrgtCn:"타 지역"}])
    expect(checkIdentity(row,{...detail,...change})).toBeTruthy();
});

it("교육청 통합 표기는 광주 동부교육지원청과 대상 학군이 함께 확인돼야 한다",()=>{
  const row = {sourceId:"WLF00006509",region:"전남광주통합특별시",title:"중학교 학생 통학교통비 지원(제4학교군에서 제5학교군으로 진학하는 학생 통학교통비 지원)"};
  const detail = {...source,wlfareInfoId:row.sourceId,wlfareInfoNm:row.title,addr:" 광주광역시교육청",
    bizChrDeptNm:"광주광역시교육청 광주광역시동부교육지원청 교육지원국 중등특수교육지원과",wlfareSprtTrgtCn:"광주양산초 제4학교군 제5학교군"};
  expect(checkIdentity(row,detail)).toBeNull();
  expect(checkIdentity(row,{...detail,addr:""})).toBeTruthy();
});

it("검수된 관할로 좁혀 저장한 사업은 다음 수집에서 관할을 넓히지 않는다", async () => {
  const sourceId = "WLF00006695", title = "육아휴직 대체인력 근로자 지원";
  const url = sourceUrl.replace(id,sourceId);
  const data = { ...source, wlfareInfoId:sourceId, wlfareInfoNm:title, addr:" ",
    bizChrDeptNm:"전남광주통합특별시 노동일자리정책관", wlfareSprtTrgtCn:"광주광역시 소재 우선지원대상기업" };
  const row = {source_id:sourceId,title,region:"광주광역시",source_url:url};
  const chain = {select:()=>chain,eq:()=>chain,in:async (field:string)=>({data:field==="source_id"?[row]:[]})};
  const guard = localReview({from:()=>chain} as never);
  vi.stubGlobal("fetch", async()=>new Response(JSON.stringify(JSON.stringify(data)).slice(1,-1)));
  try {
    const saved = await guard.review([{sourceId,title,region:"전남광주통합특별시",sourceUrl:url,
      source:"지자체",table:"welfare",sourceCode:"local-welfare",description:"변경"}]);
    expect(saved[0]?.region).toBe("광주광역시");
  } finally { vi.unstubAllGlobals(); }
});

it("공식 주소가 이미 연결된 사업은 표기와 번호가 달라도 중복 생성하지 않는다",async()=>{
  const chain = {select:()=>chain,eq:()=>chain,in:async (field:string)=>({
    data:field==="source_url"?[{source_url:sourceUrl}]:[]})};
  const guard = localReview({from:()=>chain} as never);
  expect(await guard.review([{...item,source:region,sourceCode:"local-welfare",table:"welfare"}])).toEqual([]);
  expect(guard.report()).toContain("기존 원문 연결");
});

it("기존 사업 확인 시간을 다 써도 신규 원문을 검수한다", async () => {
  const chain = {select:()=>chain,eq:()=>chain,in:async(field:string, ids:string[])=>({
    data:field==="source_id" && ids.includes(id)?[{source_id:id,title:item.title,source_url:sourceUrl,region,serv_id:id}]:[]
  })};
  const guard = localReview({from:()=>chain} as never);
  const program = {...item,table:"welfare" as const,sourceCode:"local-welfare",source:region};
  const clock = vi.spyOn(Date,"now").mockReturnValue(1882 * 86400000);
  vi.stubGlobal("fetch",async (url:string)=>{
    clock.mockReturnValue(1882 * 86400000 + 45001);
    const data = {...source,wlfareInfoNm:url.includes(id)?title:"다른 사업",wlfareInfoId:new URL(url).searchParams.get("wlfareInfoId")};
    return new Response(JSON.stringify(JSON.stringify(data)).slice(1,-1));
  });
  try {
    await guard.review([program]);
    const next = "WLF00008888";
    expect(await guard.review([{...program, title: "다른 사업 ("+region+")",sourceId:next,sourceUrl:sourceUrl.replace(id,next)}])).toHaveLength(1);
  } finally {clock.mockRestore();vi.unstubAllGlobals();}
});
