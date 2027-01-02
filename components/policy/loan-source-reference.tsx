// 지난 공고는 신청 주소로 쓰지 않고 시점과 차이를 참고 자료 옆에 표시한다.
const references = [
  {
    id: "62", name: "미소금융 취약계층자립자금", agency: "서민금융진흥원",
    label: "복지로 과거 안내서 29쪽 보기 (PDF)",
    url: "https://www.bokjiro.go.kr/ssis-tbu/cms/pc/news/promotion/__icsFiles/afieldfile/2021/08/12/152334364426025.pdf#page=29",
    note: "이 안내서는 과거 자격 기준을 설명합니다. 현재 취급 여부와 자격은 미소금융 지점에서 확인하세요.",
  },
  {
    id: "183", name: "전북 기술창업 활성화 특례보증", agency: "전북신용보증재단",
    label: "기업마당 2024년 전북 특례보증 공고 보기",
    url: "https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000101229",
    note: "이 공고는 조기 종료됐습니다. 새 모집 여부는 전북신용보증재단에 문의하세요.",
  },
  {
    id: "192", name: "충청남도 소상공인자금", agency: "충남신용보증재단",
    label: "기업마당 2026년 충남 소상공인자금 공고 보기",
    url: "https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000117094",
    note: "2026년 공고의 사업 전체 최대 한도와 이 페이지의 상품 한도는 다릅니다. 본인에게 적용되는 한도는 충남신용보증재단에서 확인하세요.",
  },
  {
    id: "279", name: "민간사업수행기관 생활안정자금_재단법인 밴드", agency: "서민금융진흥원",
    label: "서민금융진흥원 민간사업수행기관 안내 보기",
    url: "https://www.kinfa.or.kr/financialProduct/privateBusinessFunds.do",
    note: "안내 하단의 생활안정자금 항목에서 재단법인 밴드를 확인하세요. 기관 명단은 2025년 기준입니다. 페이지가 열리지 않으면 서민금융콜센터 1397로 문의하세요.",
  },
];

type Props = { sourceCode: string | null; sourceId: string | null; title: string; agency: string | null };

// 같은 번호의 다른 상품에 전화 안내가 붙지 않도록 수집처와 상품명도 대조한다.
const microLoans = new Map([
  ["fsc/53", "미소금융 사업수행기관 창업·운영자금_창업자금"],
  ["fsc/55", "미소금융 사업수행기관 창업·운영자금_운영자금"],
  ["fsc/57", "미소금융 운영자금"],
  ["fsc/58", "미소금융 사업수행기관 창업·운영자금_시설개선자금"],
  ["fsc/66", "미소금융 운영자금_무등록사업자"],
  ["kinfa/332", "미소금융 운영자금_청년"],
  ["kinfa/333", "미소금융 운영자금_프리랜서"],
]);

// 검수한 상품만 연결하고 같은 번호로 상품명이 바뀌면 안내를 중단한다.
const creditLoans = new Map([
  ["79", "희망사다리론"],
  ["80", "희망사다리론_학자금"],
  ["81", "사회복지론"],
  ["82", "새출발 마중물론"],
  ["83", "신용카드 사랑가득론"],
  ["84", "새희망 힐링론"],
  ["85", "개인회생론"],
  ["86", "제주특별자치도 혼디론"],
  ["87", "강원도 재기성공자금"],
  ["88", "대구광역시 울타리론"],
  ["89", "경기도 재도전론"],
  ["90", "대전광역시 드림론"],
  ["91", "부산광역시 부비론"],
  ["92", "경상북도 낙동강론"],
  ["93", "LH공사 행복론"],
  ["94", "광주광역시 빛고을론"],
  ["95", "인천광역시 어진론"],
  ["96", "서울특별시 한강론"],
  ["97", "충청남도 더행복충남론"],
  ["98", "전라북도 더불어행복론"],
  ["176", "경상남도 경남희망론"],
  ["198", "은행동행론"],
]);

const daejeonContacts = [
  ["재단 대표", "042-380-3800"], ["중구지점", "042-380-3802"],
  ["서구지점", "042-380-3806"], ["유성지점", "042-380-3807"],
  ["동구지점", "042-380-3805"], ["대덕지점", "042-380-3804"],
];

export function LoanSourceReference({ sourceCode, sourceId, title, agency }: Props) {
  const name = microLoans.get(sourceCode + "/" + sourceId);
  if (name && agency === "서민금융진흥원" && title === (sourceCode === "fsc" ? name + " (" + agency + ")" : name)) {
    const url = sourceId === "53" || sourceId === "58"
      ? "https://mmc.kinfa.or.kr/view/pdt/KFA_PDT_04010000"
      : "https://www.kinfa.or.kr/financialProduct/smileFinanceFunds.do";
    return (
      <aside aria-label="미소금융 상담" className="my-4 rounded-2xl bg-blue-50 p-4 text-grey-900">
        <strong>미소금융 상담</strong>
        <p className="mt-1 text-[15px] leading-relaxed">공식 안내가 열리지 않으면 1397로 전화해 가까운 미소금융 지점을 확인하세요.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="inline-flex min-h-12 items-center rounded-xl bg-blue-800 px-4 font-semibold text-white"
            href="tel:1397">1397 전화 상담</a>
          <a className="inline-flex min-h-12 items-center px-3 font-semibold text-blue-800 underline"
            href={url} target="_blank" rel="noopener noreferrer">공식 안내 보기</a>
        </div>
      </aside>
    );
  }
  // 다른 수집처에서 동일한 번호를 쓰거나 상품이 교체되면 연결하지 않는다.
  if (sourceCode !== "fsc") return null;
  const creditName = creditLoans.get(sourceId ?? "");
  if (creditName && agency === "신용회복위원회" && title === creditName + " (신용회복위원회)") {
    return (
      <aside aria-label="신용회복위원회 채무상담" className="my-4 rounded-2xl bg-blue-50 p-4 text-grey-900">
        <strong>신용회복위원회 채무상담</strong>
        <p className="mt-1 text-[15px] leading-relaxed">상품 안내가 열리지 않으면 1375로 전화해 상담받으세요.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="inline-flex min-h-12 items-center rounded-xl bg-blue-800 px-4 font-semibold text-white"
            href="tel:1375">1375 전화 상담</a>
          <a className="inline-flex min-h-12 items-center px-3 font-semibold text-blue-800 underline"
            href="https://www.fsc.go.kr/po010101/87323" target="_blank" rel="noopener noreferrer">금융위원회 채무상담 안내</a>
        </div>
      </aside>
    );
  }
  if (sourceId === "300" && agency === "대전신용보증재단" && title === "보증부 서민대출(햇살론) 협약보증 (대전신용보증재단)") {
    return (
      <aside aria-label="대전 햇살론 문의" className="my-4 rounded-2xl bg-blue-50 p-4 text-grey-900">
        <strong>대전 햇살론 문의</strong>
        <p className="mt-1 text-[15px] leading-relaxed">보증 상담은 관할 지점으로, 담당 지점을 모르면 재단 대표번호로 문의하세요.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {daejeonContacts.map(([label, phone]) => (
            <a key={phone} className="inline-flex min-h-12 items-center rounded-xl bg-white px-3 font-semibold text-blue-800"
              href={"tel:" + phone}>{label} {phone}</a>
          ))}
        </div>
        <a className="mt-1 inline-flex min-h-12 items-center font-semibold text-blue-800 underline"
          href="https://www.sinbo.or.kr/sub02_04_02_01/view/page/2/id/102" target="_blank" rel="noopener noreferrer">재단 햇살론 안내 보기</a>
      </aside>
    );
  }
  const item = references.find(entry => entry.id === sourceId && entry.agency === agency &&
    title === entry.name + " (" + entry.agency + ")");
  if (!item) return null;
  return (
    <aside aria-label="공식 참고 자료" className="my-4 rounded-2xl bg-blue-50 p-4 text-grey-900">
      <strong>공식 참고 자료</strong>
      <p className="mt-2 text-[15px] leading-relaxed">{item.note}</p>
      <a className="mt-1 inline-flex min-h-12 items-center font-semibold text-blue-800 underline"
        href={item.url} target="_blank" rel="noopener noreferrer">{item.label}</a>
    </aside>
  );
}
