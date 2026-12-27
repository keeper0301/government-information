// 포천시 공고 807649와 같은 사업으로 확인된 복지로 주소만 사용합니다.
const riceSources = new Set([
  "https://www.bokjiro.go.kr/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do?wlfareInfoId=WLF00006804&wlfareInfoReldBztpCd=02",
  "https://www.pocheon.go.kr/www/selectBbsNttView.do?bbsNo=5014&nttNo=807649&key=3731&pageUnit=10&pageIndex=1",
]);

export const ricePeriods = "2027년 매 분기 재신청 · 1분기 3월 1~31일 · 2분기 6월 1~30일 · 3분기 9월 1~30일 · 4분기 11월 1~30일";

// 다음 연도나 접수 기간이 바뀐 공고에는 기존 설명을 덧씌우지 않습니다.
export function isRicePeriod(url: string | null, start: string | null, end: string | null) {
  return !!url && riceSources.has(url) && start === "2027-03-01" && end === "2027-03-31";
}

export function riceNoticeSummary() {
  return {
    who: "포천시에 거주하는 2자녀 이상 가정 중 만 18세 이하 자녀가 1명 이상인 가구",
    amount: "자녀 수에 따라 매 분기 포천 쌀을 차등 지원합니다.",
    how: "행정복지센터 방문 신청 · 온라인 신청은 2027년 도입 예정",
    steps: [
      { text: "기존에 지원받은 가구도 매 분기 접수 기간에 다시 신청해야 합니다." },
      { text: "주소지 읍·면·동 행정복지센터를 방문해 신청할 수 있습니다." },
      { text: "포천시는 2027년부터 ‘포천살이’에서 방문 없이 온라인으로도 신청을 받을 예정입니다." },
      { text: "접수 기간을 놓치면 해당 분기에는 지원받을 수 없습니다." },
    ],
  };
}
