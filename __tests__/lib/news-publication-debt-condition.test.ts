import { expect, it } from 'vitest';
import { debtConditionIssue } from '@/lib/news-publication/debt-condition';
import { newsDraftIssue, type NewsDraft } from '@/lib/news-publication/validation';
import { CONTENT_REVIEW_GUIDANCE, contentDepthIssue } from '@/lib/news-publication/content-depth';

// 실제 보류 초안에서 혼동한 두 가지 조건만 담은 시험용 원문입니다.
const quotes = ['전화는 상담 창구입니다.', '학자금 대출은 별도 상담이 있습니다.', '통신비 연체도 상담합니다.'];
const student = '학자금 대출 역시 3개월 이상 연체되면 채무조정 대상이 될 수 있으며 연체 청년에게 재무 상담을 제공합니다.';
const telecom = '통신 요금만 단독으로 연체되면 신청할 수 없으며, 금융기관 채무와 함께 연체된 경우에 한해 통합 조정이 가능하다.';
const body = [...quotes, student, telecom, '조정받아 3개월 이상 성실히 갚으면 회선을 이용할 수 있습니다.'].join(' ');
const draft: NewsDraft = {
  kind: 'application', title: '채무상담 안내와 실제 신청의 차이', question: '상담과 조정은 무엇이 다른가요?',
  answer: '전화로는 제도를 안내받고 실제 신청은 별도 창구에서 진행합니다.', audience: '연체 문제로 상담이 필요한 사람',
  sections: [
    { heading: '상담과 신청의 구분', quote: quotes[0], paragraphs: [
      '상담 창구에서는 어떤 채무를 안고 있는지에 따라 이용할 수 있는 제도를 안내합니다. 상담을 받았다는 사실만으로 개인에게 채무 감면이 확정되지는 않습니다.'] },
    { heading: '학자금 대출 안내', quote: quotes[1], paragraphs: [
      '학자금 대출을 3개월 이상 연체하면 채무조정 대상이 될 수 있습니다. 청년에게는 자신의 재무 상태와 신용 관리 방법을 살펴볼 수 있는 별도의 상담 경로가 있습니다.'] },
    { heading: '생활 요금 상담', quote: quotes[2], paragraphs: [
      '통신비만 연체했다면 통합 조정을 신청할 수 없습니다. 금융기관 채무도 함께 연체한 경우에만 두 채무를 묶어 조정할 수 있습니다.'] },
  ],
};

it('상담과 조정, 통신비 단독 연체와 동시 연체를 구분하면 통과한다', () => {
  expect(newsDraftIssue(draft, body)).toBeNull();
});

it.each([
  '학자금 대출이 3개월 이상 연체된 청년은 일대일 맞춤형 신용 재무 상담을 이용할 수 있습니다.',
  '학자금 대출이 3개월 이상 연체돼야만 무료 상담을 받을 수 있습니다.',
  '무료 상담을 받으려면 학자금 대출을 3개월 이상 연체해야 합니다.',
])('학자금 채무조정 조건을 상담 조건으로 쓰면 보류한다: %s', answer => {
  expect(newsDraftIssue({ ...draft, answer }, body)).toContain('학자금');
});

it.each([
  '통신 요금만 연체돼도 금융 채무와 통신 채무의 통합 조정을 신청할 수 있습니다.',
  '통신비만 연체해도 통합 채무조정이 가능합니다.',
  '금융 채무와 통신 채무를 한 번에 신청해 나누어 갚을 수 있습니다.',
  '통신비 연체자는 통합 조정을 신청할 수 있습니다.',
])('다른 문단의 올바른 조건으로 잘못된 안내를 덮지 않는다: %s', answer => {
  expect(newsDraftIssue({ ...draft, answer }, body)).toContain('통신');
});

it('전화 상담과 조정 후 상환 기간만 안내하면 통합 조정 신청으로 오인하지 않는다', () => {
  const answer = '통신비만 연체해도 전화 상담은 가능합니다. 조정 후 3개월 이상 성실히 갚으면 회선을 이용할 수 있습니다.';
  expect(newsDraftIssue({ ...draft, answer }, body)).toBeNull();
});

it('조건이 다른 사업에는 이번 원문의 기준을 강제하지 않는다', () => {
  const answer = '학자금 대출을 3개월 이상 연체해야 무료 상담을 신청할 수 있습니다.';
  expect(newsDraftIssue({ ...draft, answer }, quotes.join(' ') + ' 상담 기준은 3개월 이상입니다.')).toBeNull();
});

it('판정 예시를 그대로 쓰지 않도록 안내하며 배경만 있는 결과는 자동 승격하지 않는다', () => {
  expect(CONTENT_REVIEW_GUIDANCE).toContain('상담과 신청');
  const sections = Object.fromEntries(draft.sections.map((_, sectionIndex) => [sectionIndex, {
    sectionIndex, paragraphIndex: 0, role: 'context', reason: '청년의 학자금 대출과 관련된 상담 제도를 소개합니다.',
  }]));
  expect(contentDepthIssue({ sections, missingFacts: [] }, draft)).toContain('구체적인 정보가 부족');
});

it.each([
  '학자금 대출이 3개월 연체되기 전에도 재무 상담을 신청할 수 있습니다.',
  '학자금 대출 상담은 3개월 이상 연체해야만 받을 수 있는 것이 아닙니다.',
  '학자금 대출은 상담 후 3개월 이상 연체 시 채무조정을 신청할 수 있습니다.',
  '통신비와 금융 채무의 통합 조정 안내',
  '금융기관 채무와 통신비를 함께 연체한 경우에만 통합 조정이 가능합니다.',
  '통신비와 금융 채무를 함께 연체한 사람만 통합 조정을 신청할 수 있습니다.',
  '통신비만 연체된 경우 통합 조정은 어렵고 전화 상담은 가능합니다.',
])('정상 조건과 단순 안내는 보존한다: %s', answer => {
  expect(newsDraftIssue({ ...draft, answer }, body)).toBeNull();
});

it.each([
  '통신비만 연체돼도 금융·통신 채무를 통합해 조정할 수 있습니다.',
  '통신비만 연체해도 채무조정을 신청할 수 있습니다.',
  '통신비와 금융채무를 한꺼번에 신청할 수 있습니다.',
  '금융 채무와 통신 채무를 통합 조정할 수 있습니다. 금융기관 채무가 연체되지 않은 경우에만 가능합니다.',
])('통신비 제한을 우회하는 표현도 보류한다: %s', answer => {
  expect(newsDraftIssue({ ...draft, answer }, body)).toContain('통신');
});

it('학자금 조건만 고친 뒤에도 통합 조정의 필수 조건 누락을 별도로 보류한다', () => {
  const value = structuredClone(draft);
  value.sections[2].paragraphs[0] = '통신비 연체는 전화로 상담합니다. 금융 채무와 통신 채무를 한 번에 신청해 나누어 갚습니다.';
  expect(newsDraftIssue(value, body)).toContain('통신');
});

it.each([
  '통신비만 연체해도 전화 상담을 신청할 수 있습니다.',
  '통신비 단독 연체도 상담은 가능하지만 통합 조정 신청은 안 됩니다.',
  '학자금 대출이 3개월 이상 연체돼야 상담을 받는다는 뜻은 아닙니다.',
  '학자금 대출의 3개월 연체는 채무조정 기준이고 무료 상담의 전제는 아닙니다.',
])('조건을 부정하거나 상담만 신청하는 문장을 보존한다: %s', answer => {
  expect(newsDraftIssue({ ...draft, answer }, body)).toBeNull();
});

it.each([
  '학자금 대출이 3개월 이상 연체되면 채무조정 대상이 되며, 한국장학재단과 연계한 일대일 신용 재무 상담을 받을 수 있다.',
  '학자금 대출을 3개월 이상 연체하면 채무조정 대상입니다.',
  '학자금 대출 3개월 연체 시 채무조정 대상이 됩니다.',
  '학자금 대출 3개월 연체 시 채무조정 대상으로 확정됩니다.',
  '학자금 대출 3개월 연체 시 채무조정 대상이 된다며 상담을 권했다.',
  '학자금 대출 3개월 연체 시 채무조정 대상이 된다. 이후 별도로 신청한다.',
])('원문의 가능성을 확정으로 바꾼 문장을 보류한다: %s', answer => {
  expect(newsDraftIssue({ ...draft, answer }, body)).toContain('될 수');
});

it('원문이 확정한 경우와 확정을 부정하는 경우에는 보류하지 않는다', () => {
  const claim = '학자금 대출을 3개월 이상 연체하면 채무조정 대상이 됩니다.';
  expect(debtConditionIssue([claim], claim)).toBeNull();
  expect(debtConditionIssue([claim], student)).toContain('될 수');
  expect(debtConditionIssue(['학자금 대출을 3개월 연체하면 채무조정 대상으로 확정되는 것은 아닙니다.'], student)).toBeNull();
  expect(debtConditionIssue(['학자금 대출을 3개월 연체해도 채무조정 대상이 된다는 뜻은 아닙니다.'], student)).toBeNull();
  expect(debtConditionIssue(['학자금 대출을 3개월 연체하면 채무조정 대상이 될 수 있습니다.'], student)).toBeNull();
});

it('제목에 적힌 잘못된 조건도 보류한다', () => {
  expect(newsDraftIssue({ ...draft, title: '통신비만 연체해도 통합 조정 가능' }, body)).toContain('통신');
});

it('연체 조건이 상담에 붙어 있으면 같은 문장의 조정 언급으로 덮지 않는다', () => {
  const answer = '학자금 대출이 3개월 이상 연체된 채무조정 대상만 상담을 받을 수 있습니다.';
  expect(newsDraftIssue({ ...draft, answer }, body)).toContain('학자금');
});
