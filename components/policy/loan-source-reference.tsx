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

export function LoanSourceReference({ sourceCode, sourceId, title, agency }: Props) {
  // 다른 수집처에서 동일한 번호를 쓰거나 상품이 교체되면 연결하지 않는다.
  if (sourceCode !== "fsc") return null;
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
