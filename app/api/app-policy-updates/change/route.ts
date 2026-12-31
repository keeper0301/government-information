import { applicationCloseTime } from "@/lib/policy/application-deadline";
import { officialUrl } from "@/lib/collectors/local-welfare-source";
import { createHash } from "node:crypto";
import { createPublicClient } from "@/lib/supabase/public";
import { verifiedClosure } from "@/lib/policy/verified-closure";
import { legacyPeriod } from "@/lib/app-policy-period";
import { isRiceNotice, quarterlyPeriods } from "@/lib/policy/quarterly-periods";

// 연락처와 조회수는 제외하고 내용이 바뀌었는지 비교할 값만 돌려줍니다.
function stamp(...values: unknown[]) {
  const fields = values.map(value => String(value ?? "").replace(/\s+/g, " ").trim());
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

// 기존 알림과 비교할 때만 교정 전 금리 문구를 사용합니다. 한도는 별도로 비교합니다.
function rateForComparison(row: Row) {
  const rate = row.interest_rate;
  if (row.source_code !== "kinfa" && row.source_code !== "fsc") return rate;
  // 미소금융 네 상품의 상한 표기 정정만 이전 금리로 비교합니다.
  if (row.source_code === "kinfa" && row.source === "서민금융진흥원" && rate === "연 4.5% 이내") {
    const product = [
      ["330", "청년 미래이음 대출", "youngFutureLinkLoan", "최대 500만원", "4.5% (4.5)"],
      ["331", "금융취약계층 생계자금", "financialGroupAid", "최대 500만원", "4.5%"],
      ["332", "미소금융 운영자금_청년", "smileFinanceFunds", "최대 3000만원", "4.5% (4.5)"],
      ["333", "미소금융 운영자금_프리랜서", "smileFinanceFunds", "최대 1000만원", "4.5%"],
    ].find(([id, name, page, limit]) => row.source_id === id && row.title === name &&
      row.source_url === "https://www.kinfa.or.kr/financialProduct/" + page + ".do" && row.loan_amount === limit);
    if (product) return product[4];
  }
  // 금융위 대표 상품의 제목에는 기관명이 붙습니다.
  const title = (name: string) => row.source_code === "fsc" ? name + " (" + row.source + ")" : name;
  if (row.source_id === "270" && row.source === "소상공인시장진흥공단" && row.title === title("혁신성장촉진자금")
    && row.source_url === "https://mss.go.kr/site/smba/ex/bbs/View.do?bcIdx=1072683&cbIdx=310"
    && rate === "정책자금 기준금리 + 0.4%p (변동금리)") return "3.91% (변동금리)";
  if (row.source_id === "303" && row.source === "경남신용보증재단" && row.title === title("창원시 희망더드림 특별자금")
    && row.source_url === "https://www.bizinfo.go.kr/see/seeh/selectSmesPblancView.do?pblancId=PBLN_000000000110103"
    && rate === "취급 금융기관에 확인 (2025년 공고 기준 1년간 연 2.5% 이자 지원)") return "2.5%";
  if (row.source_code === "kinfa" && row.source_id === "305" && row.source === "새마을금고중앙회"
    && row.title === "햇살론 플러스(자영업자)" && row.source_url === "https://www.kfcc.co.kr/newsCenter/newsCenterDetail.do?no=2285"
    && rate === "기준금리 + 가산금리 최대 2.5%p") return "기준금리 + 2.5%";
  return rate;
}

// 광주 재단의 2025년 자료와 정확히 일치하는 안내 교정만 기존 알림값으로 비교한다.
const gwangjuNotices = [
  ["306", "2025 광산구 소상공인 상생 특례보증", "3852", "4.5%", "취급은행 확인 (첫 1년 이자 4.5% 지원)"],
  ["307", "2025 남구 소상공인 특례보증", "3855", "4%", "취급은행 확인 (첫 1년 이자 연 4% 지원)"],
  ["308", "2025 동구 소상공인 특례보증", "3854", "5.5%", "첫 1년 연 최대 5.5% (해당 기간 이자 전액 지원)"],
  ["309", "2025 서구 영세 소상공인 특례보증", "3856", "중저신용 5% · 고신용 4%", "취급은행 확인 (첫 1년 이자 4~5% 지원)"],
  ["310", "2025 북구 소상공인 디딤돌 특례보증", "3853", null, null],
] as const;
const gwangjuSource = "https://www.gjsinbo.or.kr/index/board/psd02?action=view&bbs_id=8&d=notification2&data_id=";
const originalLimit = "최대 2000만원";
const northLimit = "일반 최대 2,000만원 · 영세관광사업자·재창업 사업자 최대 3,000만원";

// 이미 저장한 알림 비교값을 유지하도록 확인된 표기만 과거 문자열로 환산합니다.
// 숫자·상품번호·기관이 다르면 새 값을 그대로 비교합니다. 화면 원문은 변경하지 않습니다.
// 원문과 교정한 두 값이 모두 일치할 때만 이전 주소별 알림 기준을 복원한다.
// 상품번호, 기관, 대표 제목, 원문, 이전 한도·금리, 교정 한도·금리 순서다.
const reviewedLoans = [
  ["32","광주신용보증재단","금융기관 협약보증 (광주신용보증재단)","https://www.keepioo.com/loan/798807f9-53b7-4852-ad64-a951399740ea/source","20000만원","은행별 상이 (변동금리)","광주·신한·하나은행 2억원 이내, 카카오뱅크·국민은행 1억원 이내","은행별 상이 (변동금리)"],
  ["54","서민금융진흥원","미소금융 창업자금_생계형차량 구입자금 (서민금융진흥원)","https://www.keepioo.com/loan/d6003a1f-c9fb-4afc-bdb9-901b5fde0820/source","2000만원","4.5% (변동금리)","2000만원","연 4.5% 변동 (거치 중 1천만원 이하 2%, 초과 4.5%)"],
  ["56","서민금융진흥원","미소금융 창업자금_창업초기 시설자금 (서민금융진흥원)","https://www.keepioo.com/loan/12ffad62-9214-4fc7-9376-88e1c674769e/source","2000만원","4.5% (변동금리)","2000만원","연 4.5% 변동 (거치 중 1천만원 이하 2%, 초과 4.5%)"],
  ["301","부산신용보증재단","코로나피해 소상공인 분할상환 특례보증 (부산신용보증재단)","https://www.mss.go.kr/site/smba/ex/bbs/View.do?bcIdx=1060593&cbIdx=86&parentSeq=1060593","10000만원","1%","10000만원","은행 약정금리에서 1%포인트 감면 (지원 대상)"],
  ["302","부산신용보증재단","2025년 부산시 임차 소상공인 지원 협약보증 (부산신용보증재단)","https://www.keepioo.com/loan/7f84963f-8e3c-4d64-a21f-3706ca429071/source","15000만원","1%","15000만원","취급은행 확인 (2025년 협약, 실제 적용금리 미확인)"],
  ["304","부산신용보증재단","햇살론 플러스 (부산신용보증재단)","https://www.keepioo.com/loan/4deb652c-36ee-45a6-849c-e963dfe95b7f/source","3000만원",null,"3000만원","협약 금융기관에 확인 (보증료 0.8% 별도)"],
  ["288","강원신용보증재단","[과거 상품] 2025 강원특별자치도 소상공인 경영안정자금 협약보증(상반기) (강원신용보증재단)","https://www.gwsinbo.or.kr/board/board_view.php?view_id=121&board_name=product_end&page=1","5000만원","2%","5000만원","은행 약정금리 (2년간 이자 2% 지원)"],
  ["289","강원신용보증재단","[과거 상품] 2025 원주시 출연 소상공인 협약보증 (강원신용보증재단)","https://www.gwsinbo.or.kr/board/board_view.php?view_id=130&board_name=product_end&page=1","5000만원","3%","5000만원","은행 약정금리 (3년간 이자 3% 지원)"],
  ["293","강원신용보증재단","[과거 상품] 2025 강원특별자치도 소상공인 경영안정자금 협약보증(하반기) (강원신용보증재단)","https://www.gwsinbo.or.kr/board/board_view.php?view_id=120&board_name=product_end&page=1","5000만원","2%","5000만원","은행 약정금리 (2년간 이자 2% 지원)"],
  ["294","강원신용보증재단","[과거 상품] 2025 정선군 출연 소상공인 협약보증 (강원신용보증재단)","https://www.gwsinbo.or.kr/board/board_view.php?view_id=119&board_name=product_end&page=1","5000만원","3%","5000만원","은행 약정금리 (5년간 이자 3% 지원)"],
  ["210","강원신용보증재단","청년창업자금 무이자 대출지원","https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000121832","5000만원","은행별 상이 (변동금리)","1억원","은행별 상이 (변동금리)"],
  ["183","전북신용보증재단","전북 기술창업 활성화 특례보증 (전북신용보증재단)","https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000101229","9000만원","~2.68% (변동금리)","청년 최대 4,500만원 · 일반기술 최대 9,000만원","은행 약정금리 (2024년 공고 기준 8년간 이자 2.8% 지원)"],
  ["244","전북신용보증재단","고창군 희망더드림 특례보증 (전북신용보증재단)","https://www.jbcredit.or.kr/site/menu/MENU_000000000000040/board/view/NTT_005309","5000만원","2.1% (변동금리)","5000만원","연 약 1.84% 이내 (2026.2.3. 기준)"],
  ["245","전북신용보증재단","완주군 희망더드림 특례보증 (전북신용보증재단)","https://www.jbcredit.or.kr/site/menu/MENU_000000000000040/board/view/NTT_005345","5000만원","1.66% (변동금리)","5000만원","연 1.88% (2026.2.20. 기준)"],
  ["269","소상공인시장진흥공단","재도전특별자금 (소상공인시장진흥공단)","https://www.mss.go.kr/site/smba/ex/bbs/View.do?bcIdx=1072683&cbIdx=310&parentSeq=1072683","7000만원","5.11% (변동금리)","일반 7천만원 · 희망 1억원 · 도약 2억원 이내","정책자금 기준금리 + 일반 1.6·희망 0.6·도약 0.4%p (변동금리)"],
  ["271","소상공인시장진흥공단","민간투자연계형매칭융자 (소상공인시장진흥공단)","https://www.mss.go.kr/site/smba/ex/bbs/View.do?bcIdx=1072683&cbIdx=310&parentSeq=1072683","50000만원","3.91% (변동금리)","연간 민간투자금의 5배와 5억원 중 낮은 금액","정책자금 기준금리 + 0.4%p (변동금리)"],
  ["50","서민금융진흥원","햇살론유스 (서민금융진흥원)","https://www.kinfa.or.kr/financialProduct/hessalLoanYoos.do","1200만원","3.5% (고정금리)","1200만원","연 4% (사회적 배려 대상자 지원 후 연 1.9%, 보증료 별도)"],
  ["286","서민금융진흥원","햇살론119 (서민금융진흥원)","https://www.kinfa.or.kr/financialProduct/hessalLoanEmergency.do","2000만원","은행별 상이(6~7%)","3000만원","연 6% 이내 (은행별 상이, 보증료 연 0.5% 별도)"],
] as const;

function reviewedLoanStamp(row: Row, originalSource: string | null) {
  // 청년창업자금은 서민금융진흥원이 대표이고 나머지는 금융위원회가 대표다.
  if (row.source_code !== (row.source_id === "210" ? "kinfa" : "fsc")) return null;
  const rule = reviewedLoans.find(([id,source,title,url,,,limit,rate]) =>
    row.source_id === id && row.source === source && row.title === title && row.source_url === url &&
    row.interest_rate === rate && (id === "210" ? row.loan_amount === "최대 " + limit : row.loan_amount === limit ||
      (originalSource === "kinfa" && /^\d+만원$/.test(limit) && row.loan_amount === "최대 " + limit)));
  if (!rule) return null;
  const [,,,,oldLimit,oldRate] = rule;
  return stamp((originalSource === "kinfa" ? "최대 " : "") + oldLimit, oldRate);
}

function loanStamp(row: Row, previousAddress: boolean) {
  let amount = row.loan_amount, rate = rateForComparison(row);
  // 두 상품의 공시일·금리·한도와 원문까지 모두 맞을 때만 교정 전 주소별 비교값을 쓴다.
  if (row.source_code === "fsc" && row.source === "우리은행" &&
      rate === "6개월 변동금리(2026년 12월 31일 우리은행 공시 기본금리 연 4.64%, 실제 적용금리는 영업점 확인)") {
    const product = [
      { id:"104", title:"우리 청년맞춤형 전세대출 (우리은행)", before:"20000만원",
        limit:"신혼·자녀양육 가구 최대 3억원, 그 외 최대 2억원(임차보증금의 90% 및 개인별 보증 한도 이내)",
        url:"https://spot.wooribank.com/pot/Dream?HOST_PRD_CD=2031305111100&PLM_PDCD=P020006110&PRD_CD=P020006110&cc=c010528%3Ac010531%3Bc012425%3Ac012399&withyou=POLON0055" },
      { id:"105", title:"우리 청년맞춤형 월세대출 (우리은행)", before:"1200만원",
        limit:"최대 1,200만원(월 최대 50만원, 월세 지급 예정액 및 대환대출 금액 이내)",
        url:"https://spot.wooribank.com/pot/Dream?HOST_PRD_CD=2031305121100&PLM_PDCD=P020006111&PRD_CD=P020006111&cc=c010528%3Ac010531%3Bc012425%3Ac012399&withyou=POLON0055" },
    ].find(item => row.source_id === item.id && row.title === item.title &&
      row.source_url === item.url && amount === item.limit);
    if (product) return stamp((previousAddress ? "최대 " : "") + product.before, "3.47% (고정금리)");
  }
  // 검수한 세 상품의 해당 원문과 교정값이 모두 일치할 때만 기존 주소별 비교값을 유지한다.
  if (row.source_code === "fsc" && row.source === "주택도시보증공사") {
    const housing = [
      ["125","05020201","주거안정 월세대출","960만원","1.3~1.8% (고정금리)","1,440만원 이내(월 60만원 이내)","우대형 연 1.3%, 일반형 연 1.8%"],
      ["129","05020101","버팀목전세자금","수도권 12,000만원(신혼, 2자녀 30,000만원), 지방 8,000만원(신혼, 2자녀 20,000만원)","2.1~2.9% (변동금리)","일반가구 수도권 1.2억원·그 외 8천만원, 신혼가구 또는 2자녀 이상 가구 수도권 2.5억원·그 외 1.6억원 이내","연 2.5~3.5% (변동금리)"],
      ["130","05030601","신혼부부전용 구입자금","40000만원","2.15~3.25% (고정금리, 변동금리)","3.2억원 이내(2025년 6월 27일 이전 계약 체결 건은 4억원 이내)","기본 연 2.55~3.85% (소득·만기 등에 따라 달라짐)"],
    ].find(([id,code,name,,,limit,interest]) =>
      row.source_id === id && row.title === name+" ("+row.source+")" &&
      row.source_url === "https://nhuf.molit.go.kr/FP/FP05/FP"+code.slice(0,4)+"/FP"+code+".jsp" &&
      amount === limit && rate === interest);
    if (housing) {
      const prefix = previousAddress && row.source_id !== "129" ? "최대 " : "";
      return stamp(prefix + housing[3], housing[4]);
    }
  }
  if (row.source_code === "kinfa" && row.source === "광주신용보증재단") {
    const notice = gwangjuNotices.find(([id, title, article]) =>
      row.source_id === id && row.title === title && row.source_url === gwangjuSource + article);
    if (notice && rate === notice[4] && amount === (notice[0] === "310" ? northLimit : originalLimit))
      return stamp(originalLimit, notice[3]);
  }
  const key = row.source_code + "/" + row.source_id;
  // 은행동행론의 금리 유형 삭제만 이전 표시와 같은 값으로 비교합니다.
  if (key === "fsc/198" && row.title === "은행동행론 (신용회복위원회)" && rate === "2~4%")
    rate = "2~4% (고정금리)";
  if (key === "kinfa/305" && amount === "운영자금 최대 2000만원, 창업자금 5000만원")
    amount = "최대 운영자금 최대 2000, 창업자금 5000만원";
  if (key === "kinfa/318") {
    if (amount === "학자금 1000만원, 그 외 1500만원") amount = "최대 학자금 1000, 그 외 1500만원";
    if (rate === "학자금 2%, 그 외 4%") rate = "학자금 2, 그 외 4%";
  }
  if ((key === "fsc/264" || key === "kinfa/264") && rate === "4.18% 이상 (변동금리)")
    rate = "4.18~% (변동금리)";
  return stamp(amount, rate);
}

// 번호가 바뀐 경우 직접 확인한 옛 번호, 대표 번호, 현재 원문과 대표 주소를 함께 대조한다.
const verified: Record<string, [string, string, string]> = {
  WLF00006363: ["WLF00003704", "WLF00006363", "89d4f827-a38f-4069-84ff-be706d9d7459"],
  WLF00002394: ["WLF00001341", "WLF00001341", "c3ba0617-3285-4a73-a01c-867f73e1962d"],
  WLF00004624: ["WLF00005351", "WLF00005351", "7444c4b5-26eb-4925-a73d-3fd09f019844"],
  WLF00006147: ["WLF00004920", "WLF00006683", "f7cb4fb4-3afe-4c28-a9a7-7c67bf209c8c"],
  WLF00002858: ["WLF00000583", "WLF00000583", "a5145e3d-f1ea-45b8-b3cc-1e818e540047"],
  WLF00000889: ["WLF00005875", "WLF00000889", "7d75fdaa-2c58-445b-86b4-8277eb3f5ee2"],
  WLF00001882: ["WLF00005689", "WLF00001882", "be820263-e50d-4368-a334-27863e9b791e"],
};

type Row = Record<string, string | null>;
// 별도 공고의 사업 총액과 개별 상품의 대출 한도는 다르므로 원래 공고만 비교한다.
const originalNotices = new Set([
  "2f79e6c9-9b80-4777-a705-821404fc6b6c/bizinfo/PBLN_000000000121832/9ea7f695-b264-44d3-826f-3e613be3b690",
  "3a0d6352-c64c-4e73-a8d9-42e3963b4ae6/press_l2_confirm/7b7c974e-3252-43ff-8b91-b4256e88f810/0ca3cdde-7eaf-497f-baa0-779e5f7b6a9f"
]);

// 동일한 단순 한도만 이전 주소의 표기로 비교한다. 금리·조건은 대표 상품 값을 쓴다.
function stableLimit(old: Row, main: Row) {
  const before = old.loan_amount ?? "";
  const after = main.loan_amount ?? "";
  const simple = /^(?:최대\s*)?((?:\d+|\d{1,3}(?:,\d{3})+)만원)$/;
  const value = before.match(simple)?.[1];
  return value && value === after.match(simple)?.[1] ? before : main.loan_amount;
}
// 다른 공고가 이미 서민금융 주소에 연결된 두 건만 기존 대표본을 유지한다.
const retained = new Set([
  "30/99e91f0e-d402-4f64-981a-6ae4e3162eca/0ca3cdde-7eaf-497f-baa0-779e5f7b6a9f",
  "210/2ce15e43-ab55-49df-a733-745977cb629e/9ea7f695-b264-44d3-826f-3e613be3b690"
]);
// 서민금융과 금융위 자료의 기관·번호·제목·원문 주소를 비교한다.
function sameProduct(old: Row, main: Row) {
  const link = (value: string | null) => value?.replaceAll("&gt;", ">") ?? "";
  return old.source_code === "kinfa" && main.source_code === "fsc" && main.source_id === old.source_id &&
    !!old.source?.trim() && old.source === main.source && !!old.title?.trim() &&
    (main.title === old.title || main.title === old.title + " (" + old.source + ")") &&
    link(main.source_url) === link(old.source_url);
}
// 예전 중기부 자료는 수집 번호가 비어 있어 공식 게시판의 상세 주소에서만 번호를 확인한다.
function mssNotice(row: Row) {
  if (row.source_code !== "mss") return null;
  const number = /^https:\/\/www\.mss\.go\.kr\/site\/smba\/ex\/bbs\/(View\.do\?cbIdx=310&bcIdx=[1-9]\d*)$/.exec(row.source_url ?? "")?.[1];
  if (!number || (row.source_id !== null && row.source_id !== number)) return null;
  return number;
}

function matches(row: Row, main: Row) {
  if (row.source_id && row.serv_id && row.source_id !== row.serv_id) return false;
  if (main.source_id && main.source_id !== main.serv_id) return false;
  if (row.source_id && row.source_id === main.serv_id) return true;
  const rule = verified[row.source_id || row.serv_id || ""];
  return !!rule && main.serv_id === rule[0] && row.duplicate_of_id === rule[2]
    && row.source_url === officialUrl(rule[1]) && main.source_url === row.source_url;
}

// 포천시 쌀 지원사업은 복지로와 시청 보도자료의 번호 체계가 다릅니다.
// 확인한 방향과 두 원문이 모두 일치할 때만 대표 공고의 일정을 사용합니다.
function verifiedRiceLink(id: string, old: Row, main: Row) {
  return id === "665d9d95-83fa-4605-9ce5-5a039073f857" &&
    old.source_code === "local-welfare" && old.source_id === "WLF00006804" &&
    (!old.serv_id || old.serv_id === old.source_id) && old.source_url === officialUrl(old.source_id) &&
    isRiceNotice(old.duplicate_of_id ?? "", main);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const path = params.get("path") ?? "";
  const includeTime = params.get("includeTime") === "1";
  const match = /^\/(welfare|loan)\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.exec(path);
  if (!match) return new Response(null, { status: 400 });
  const loan = match[1].toLowerCase() === "loan";
  try {
    const fields = "apply_start,apply_end,apply_method,target,eligibility,required_documents,";
    const client = createPublicClient();
    async function read(id: string) {
      const { data, error } = await client.from(loan ? "loan_programs" : "welfare_programs")
        .select(fields + "duplicate_of_id,source_url,source_code,source_id," + (loan ? "loan_amount,interest_rate,title,source" :
          "benefits,selection_criteria,serv_id,primary_period:raw_payload->>reqstDt,period:raw_payload->>reqstBeginEndDe"))
        .eq("id", id).not("is_hidden", "is", true).maybeSingle();
      if (error) throw new Error("공고 조회 실패");
      return data as unknown as Record<string, string | null> | null;
    }
    let row = await read(match[2]);
    const originalSource = row?.source_code ?? null;
    const previousAddress = row?.source_code === "kinfa" && !!row.duplicate_of_id;
    let quarterly = row && !loan ? quarterlyPeriods(match[2].toLowerCase(), row) : null;
    // 비공개·연쇄 연결은 거절하고 전달받은 주소의 기관과 번호를 검증한다.
    if (row?.duplicate_of_id && !(loan && originalNotices.has(
      [match[2].toLowerCase(), row.source_code, row.source_id, row.duplicate_of_id].join("/")))) {
      const number = loan ? mssNotice(row) : null;
      const finance = loan && row.source_code === "kinfa" && /^[1-9]\d*$/.test(row.source_id ?? "");
      const reverse = loan && row.source_code === "fsc" &&
        retained.has([row.source_id, match[2].toLowerCase(), row.duplicate_of_id].join("/"));
      const eligible = loan ? finance || reverse || !!number :
        row.source_code === "local-welfare" && /^WLF\d{8}$/.test(row.source_id || row.serv_id || "");
      if (!eligible) return new Response(null, { status: 404 });
      const main = await read(row.duplicate_of_id);
      if (!main || main.duplicate_of_id) return new Response(null, { status: 404 });
      if (!loan && verifiedRiceLink(match[2].toLowerCase(), row, main)) {
        quarterly = quarterlyPeriods(row.duplicate_of_id, main);
        // 출처 사이의 표현 차이로 기존 저장자에게 금액·조건 변경 알림을 보내지 않습니다.
        row = { ...row, apply_start: main.apply_start, apply_end: main.apply_end, apply_method: main.apply_method,
          primary_period: null, period: null };
      } else {
        if (!finance && !reverse && main.source_code !== row.source_code) return new Response(null, { status: 404 });
        const same = reverse ? sameProduct(main, row) : finance ? sameProduct(row, main) :
          loan ? main.source_url === row.source_url && main.source_id === number : matches(row, main);
        if (!same) return new Response(null, { status: 404 });
        row = finance || reverse ? { ...main, loan_amount: stableLimit(row, main) } : main;
      }
    }
    if (!row) return new Response(null, { status: 404 });
    const closed = !loan && verifiedClosure(match[2], row.source_code, row.source_id);
    const dates = !loan && row.apply_start === null && row.apply_end === null
      ? legacyPeriod(row.source_code, row.primary_period, row.period) ?? row : row;
    // 시각 보완만으로 기존 일정 변경 알림을 다시 보내지 않습니다.
    const time = includeTime && !closed && !quarterly && dates.apply_end
      ? { closesAt: applicationCloseTime(dates.apply_end, row.apply_method) } : {};
    return Response.json({
      ...time,
      // 시작일 변경만으로 마감 알림을 취소하지 않도록 공개 마감일을 따로 보냅니다.
      deadline: closed ? null : dates.apply_end || null,
      // 일회성 알림과 공고 변경 비교값은 유지하고 반복 접수 정보만 별도로 제공합니다.
      ...(!closed && quarterly ? { quarterly } : {}),
      ...(closed ? { closed: true } : {}),
      schedule: closed ? stamp("조기 마감") : stamp(dates.apply_start, dates.apply_end),
      amount: loan ? reviewedLoanStamp(row, originalSource) ?? loanStamp(row, previousAddress) : stamp(row.benefits),
      conditions: stamp(row.target, row.eligibility, row.selection_criteria, row.required_documents),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch { return new Response(null, { status: 503 }); }
}
