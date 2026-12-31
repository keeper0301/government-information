import Link from "next/link";
import { notFound } from "next/navigation";
import { createPublicClient } from "@/lib/supabase/public";

export const metadata = {
  title: "금융위원회 상품 자료 발췌 | 키피오",
  robots: { index: false, follow: false },
};

// 검수한 공개 항목만 비교한다. 다른 상품으로 번호가 재사용되거나 조건이 바뀌면 노출하지 않는다.
// 상품번호, 기관, 상품명, 한도, 금리, 신청 방법, 부대비용, 참고 사항 순서다.
const reviewed: Record<string, readonly string[]> = {
  "798807f9-53b7-4852-ad64-a951399740ea": ["32","광주신용보증재단","금융기관 협약보증","20000만원","은행별 상이","광주신용보증재단 홈페이지에서 보증상담 예약","보증료율 0.5~1.0%","- 광주은행, 신한은행, 하나은행 대출한도 : 기업당 보증한도 2억원 이내- 카카오뱅크, 국민은행 대출한도 : 같은 기업당 재단 보증한도 1억원 이내"],
  "d6003a1f-c9fb-4afc-bdb9-901b5fde0820": ["54","서민금융진흥원","미소금융 창업자금_생계형차량 구입자금","2000만원","4.5%","미소금융 전국 지점 방문","없음","거치금리: 1천만원 이하 대출 시 2%, 1천만원 초과 대출 시 4.5%"],
  "c603be2f-806b-41c3-9f31-ae8e337b3fb0": ["121","전북신용보증재단","진안군 소상공인 특례보증","3000만원","은행별 상이","전북신용보증재단 각 지점 문의","보증료율 : 연 1.0% 고정","-"],
  "12ffad62-9214-4fc7-9376-88e1c674769e": ["56","서민금융진흥원","미소금융 창업자금_창업초기 시설자금","2000만원","4.5%","미소금융 전국 지점 방문","없음","거치금리: 1천만원 이하 대출 시 2%, 1천만원 초과 대출 시 4.5%"],
  "0407f7e0-f368-4c4d-a40f-c008c3e293bb": ["65","서민금융진흥원","미소금융 창업자금_무등록사업자","500만원","2%","미소금융 전국 지점 방문","없음","거치금리 2.0%"],
  "c5406f1d-0c66-432c-81e6-bf60d22b6f48": ["122","전북신용보증재단","김제시 소상공인 특례보증","3000만원","은행별 상이","전북신용보증재단 각 지점 문의","보증료율 : 연 1.0% 고정","-"],
  "538bc952-ed56-416b-bd8b-214d1ef6c5f0": ["123","전북신용보증재단","전북특별자치도 천년명가 육성 특례보증","10000만원","은행별 상이","전북신용보증재단 각 지점 문의","보증료율 : 연 0.8% 고정","-"],
  "e103bcc9-9731-470a-af43-bc8282646fca": ["230","대구신용보증재단","운송업(화물,택시) 및 건설장비 운영업 저금리 상생 특별보증","20000만원","은행별 상이","관할구역 영업점 문의","보증료율 연 0.8% 고정","-"],
  "7f84963f-8e3c-4d64-a21f-3706ca429071": ["302","부산신용보증재단","2025년 부산시 임차 소상공인 지원 협약보증","15000만원","1%","-","보증료 0.9%","-"],
  "4deb652c-36ee-45a6-849c-e963dfe95b7f": ["304","부산신용보증재단","햇살론 플러스","3000만원","-","-","보증료 0.8%","-"],
};

const columns = [
  "id", "n:source_id", "source", "title", "ym:raw_payload->>basYm", "num:raw_payload->>snq",
  "org:raw_payload->>ofrInstNm", "name:raw_payload->>finPrdNm", "lim:raw_payload->>lnLmt",
  "rate:raw_payload->>irt", "method:raw_payload->>jnMthd", "fee:raw_payload->>lnIcdcst",
  "note:raw_payload->>etcRefSbjc", "state:raw_payload->>prdExisYn",
].join(",");

export default async function Source({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!Object.hasOwn(reviewed, id)) notFound();
  const { data, error } = await createPublicClient().from("loan_programs").select(columns)
    .eq("id", id).eq("source_code", "fsc").eq("is_hidden", false).is("duplicate_of_id", null)
    .maybeSingle();
  if (error) throw new Error("공개 상품 자료를 불러오지 못했습니다.");
  const row = data as unknown as Record<string, string> | null;
  if (!row || row.id !== id || row.ym !== "202611" || row.state !== "Y" ||
      row.n !== row.num || row.org !== row.source || row.title !== row.name + " (" + row.org + ")" ||
      ["num","org","name","lim","rate","method","fee","note"].some((key,i) => row[key] !== reviewed[id][i])) {
    notFound();
  }

  const fields = [
    ["제공기관", row.org], ["한도", row.lim], ["금리 기재값", row.rate],
    ["부대비용", row.fee], ["참고 사항", row.note], ["신청 방법", row.method],
  ];
  return (
    <main className="mx-auto max-w-2xl px-5 pb-32 pt-28 text-grey-900">
      <p className="text-sm font-semibold text-blue-700">금융위원회 자료 발췌 · 2026년 11월 · 상품번호 {row.num}번</p>
      <h1 className="mt-3 break-keep text-2xl font-bold">{row.name}</h1>
      <p className="mt-3 text-sm leading-6">키피오가 금융위원회 서민금융상품기본정보에서 발췌했습니다. 신청 가능 여부와 최종 조건은 취급기관에 확인하세요.</p>
      {row.num === "302" && <p className="mt-4 rounded-xl bg-amber-50 p-4">
        2025년 협약 상품입니다. 자료의 1%가 실제 대출금리인지 확인되지 않았습니다.
      </p>}
      <dl className="my-6 divide-y divide-grey-200 border-y border-grey-200">
        {fields.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[6rem_1fr] gap-3 py-4 leading-6">
            <dt className="font-semibold">{label}</dt>
            <dd className="break-keep">{value === "-" ? "자료에 기재되지 않음" : value}</dd>
          </div>
        ))}
      </dl>
      <a className="flex min-h-12 items-center font-semibold text-blue-700 underline"
        href="https://www.data.go.kr/data/15094787/openapi.do" target="_blank" rel="noopener noreferrer">
        공공데이터포털에서 자료 제공 정보 보기
      </a>
      <Link href={"/loan/" + id} className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-blue-700 font-semibold text-white">
        상품 안내로 돌아가기
      </Link>
    </main>
  );
}
