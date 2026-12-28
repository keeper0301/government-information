import { decemberCopy } from './december-corrections';
import { getNewsSnapshot } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { remainingCopy } from './remaining-corrections';

// 기존 연금 기사도 원본이 바뀌면 다시 검수합니다.
export function reviewedCopy(article: EditorialNews): EditorialNews | null {
  if (!article) return null;
  if (article.slug !== 'policy-brief-148977410') return decemberCopy(article) ?? remainingCopy(article);
  if (getNewsSnapshot(article) !== '31915e3ffe22b018df94928919c7247353094c69ee8e44405f5718abe327ca3d') return null;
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
