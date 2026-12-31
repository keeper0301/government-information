import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Source from "@/app/loan/[id]/source/page";

const read = vi.fn();
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => ({ from: () => ({
    select() { return this; }, eq() { return this; }, is() { return this; },
    maybeSingle: read,
  }) }),
}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("비공개"); } }));

const id = "798807f9-53b7-4852-ad64-a951399740ea";
const row = {"id":"798807f9-53b7-4852-ad64-a951399740ea","n":"32","source":"광주신용보증재단","title":"금융기관 협약보증 (광주신용보증재단)","ym":"202611","num":"32","name":"금융기관 협약보증","org":"광주신용보증재단","lim":"20000만원","rate":"은행별 상이","method":"광주신용보증재단 홈페이지에서 보증상담 예약","fee":"보증료율 0.5~1.0%","note":"- 광주은행, 신한은행, 하나은행 대출한도 : 기업당 보증한도 2억원 이내- 카카오뱅크, 국민은행 대출한도 : 같은 기업당 재단 보증한도 1억원 이내","state":"Y"};
const open = async (key = id) => renderToStaticMarkup(await Source({params:Promise.resolve({id:key})}));

it("상품번호와 기준월, 공식 근거와 은행별 한도를 표시하고 임의 필드를 제외한다", async () => {
  read.mockResolvedValueOnce({data:{...row,private:"비공개자료"}});
  const html = await open();
  for (const word of ["2026년 11월","32번",row.name,row.org,"카카오뱅크","https://www.data.go.kr/data/15094787/openapi.do"])
    expect(html).toContain(word);
  expect(html).not.toContain("비공개자료");
});

it("검수하지 않은 주소는 조회하지 않는다", async () => {
  read.mockClear();
  await expect(open("00000000-0000-0000-0000-000000000000")).rejects.toThrow("비공개");
  expect(read).not.toHaveBeenCalled();
});

it.each([{num:"31"},{ym:"202610"},{state:"N"},{org:"타 기관"},{name:"다른 상품"},
  {lim:"1억원"},{rate:"연 3%"},{note:"잘못된 한도"},{fee:"무료"},{method:"다른 창구"}])(
  "자료가 바뀌면 기존 근거를 노출하지 않는다 %o",async change=>{
    read.mockResolvedValueOnce({data:{...row,...change}});
    await expect(open()).rejects.toThrow("비공개");
  });

it("공개 자료가 없는 경우 근거를 노출하지 않는다",async()=>{
  read.mockResolvedValueOnce({data:null});
  await expect(open()).rejects.toThrow("비공개");
});


it.each([
  [{"id":"7f84963f-8e3c-4d64-a21f-3706ca429071","n":"302","source":"부산신용보증재단","title":"2025년 부산시 임차 소상공인 지원 협약보증 (부산신용보증재단)","ym":"202611","num":"302","name":"2025년 부산시 임차 소상공인 지원 협약보증","org":"부산신용보증재단","lim":"15000만원","rate":"1%","method":"-","fee":"보증료 0.9%","note":"-","state":"Y"},"실제 대출금리인지 확인되지 않았습니다"],
  [{"id":"4deb652c-36ee-45a6-849c-e963dfe95b7f","n":"304","source":"부산신용보증재단","title":"햇살론 플러스 (부산신용보증재단)","ym":"202611","num":"304","name":"햇살론 플러스","org":"부산신용보증재단","lim":"3000만원","rate":"-","method":"-","fee":"보증료 0.8%","note":"-","state":"Y"},"자료에 기재되지 않음"],
] as const)("부산 상품의 불명확한 금리를 구분한다 %#",async (item,notice)=>{
  read.mockResolvedValueOnce({data:item});
  const html = await open(item.id);
  expect(html).toContain(notice);
  expect(html).toContain(item.fee);
});

it("조회 장애를 상품 부재와 구분한다",async()=>{
  read.mockResolvedValueOnce({error:true});
  await expect(open()).rejects.toThrow("공개 상품 자료를 불러오지 못했습니다.");
});
