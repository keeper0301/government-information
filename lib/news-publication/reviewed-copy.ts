import { decemberCopy } from './december-corrections';
import { getNewsSnapshot } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';

// 12월 15일 정책브리핑 원문과 대조한 두 글만 보완합니다. 발행본 변경 시 다시 검수합니다.
const reviewed: Record<string, string> = {
  'policy-brief-148977065': '8b86c0123327e2be60c77eea6ba99ee8359f4a182af90200bf4b068b49774fd7',
  'policy-brief-148977410': '31915e3ffe22b018df94928919c7247353094c69ee8e44405f5718abe327ca3d',
};

export function reviewedCopy(article: EditorialNews): EditorialNews | null {
  if (!article) return null;
  if (!Object.hasOwn(reviewed, article.slug)) return decemberCopy(article);
  if (getNewsSnapshot(article) !== reviewed[article.slug]) return null;
  if (article.slug === 'policy-brief-148977065') {
    return { ...article, sections: [...article.sections.slice(0, 2), {
      heading: '방문 시간과 현장 구매 전 확인할 점',
      paragraphs: ['월요일은 휴무입니다. 다른 요일에는 오전 11시부터 오후 8시까지 문을 엽니다. 1층 로컬 존의 ‘집밥상;점’은 2026년 11월 24일부터 12월 31일까지 열리는 한시 행사입니다.',
        '매장 상품의 정보무늬를 휴대전화로 찍으면 롯데온에서 가격과 할인 조건을 비교할 수 있습니다. 현장에서 고른 물건을 바로 살지 온라인으로 주문할지 결정할 때 활용할 수 있습니다.'],
    }] };
  }
  return { ...article, answer: '2027년 1월 1일 시행 예정인 생애 첫 국민연금 보험료 지원의 첫 대상은 2009년생입니다. 사전 신청과 생일 이후 신청은 보험료를 계산하는 기준일이 다릅니다.',
    sections: [
      { heading: '2009년생부터 적용되는 이유', paragraphs: [
        '법 시행 이후 18세가 되는 청년부터 적용되므로 2008년생과 그 이전 출생자는 해당하지 않습니다. 소득이 없어도 신청할 수 있지만 외국인, 다른 공적연금 가입자, 국내에 거주하지 않는 27세 미만 재외국민은 제외됩니다.'] },
      { heading: '지원은 한 번이며 신청 시점에 따라 기준일이 달라집니다', paragraphs: [
        '국가가 기준소득월액 하한액에 해당하는 첫 달 보험료를 부담합니다. 사전 신청자는 18세가 되는 날, 18세 이후 신청자는 신청일의 하한액을 적용합니다. 2027년 1월 기준 금액은 4만 1000원입니다.',
        '이미 보험료를 낸 18세 청년은 보험료 지원 대신 가입 기간을 한 달 더 인정받습니다. 이후 보험료까지 계속 지원하는 제도는 아닙니다.'] },
      { heading: '언제, 어디에서 신청하나요?', paragraphs: [
        '18세 생일 3개월 전부터 27세 생일 전까지 신청할 수 있습니다. 생일 전에는 사전 신청, 생일 이후에는 일반 신청에 해당합니다.',
        '국민연금공단 누리집에서 ‘청년 생애 첫 연금보험료 지원’을 검색해 본인 또는 법정대리인 신청을 선택하세요. 미성년자도 본인 인증 후 직접 신청할 수 있습니다.'] },
    ] };
}
