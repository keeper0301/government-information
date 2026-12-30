import { expect, it } from 'vitest';
import { newsDraftIssue } from '@/lib/news-publication/validation';

const body = '지방정부에 제도개선을 권고했습니다. 모바일 전자고지 시스템을 구축하기로 했습니다. 시스템이 구축되면 전자송달에 동의한 뒤 납부할 수 있게 됩니다. 비대면진료가 오늘부터 본격 시행됩니다.';
function check(answer: string, date = '2026-12-30', source = body) {
  const draft = {
    kind: 'report', title: '주정차 위반 과태료 전자고지와 비대면진료 안내',
    question: '고지서를 휴대전화로 확인하려면 어떤 절차가 필요한가요?', audience: '주정차 위반 과태료 고지 대상자', answer,
    sections: [
      { heading: '제도 개선 권고', quote: '지방정부에 제도개선을', paragraphs: ['고지서가 늦게 배달되거나 엉뚱한 곳으로 가는 문제를 줄이기 위해 지방정부에 새로운 고지 방식을 도입하도록 권고했습니다.'] },
      { heading: '고지서 확인 방법', quote: '전자송달에 동의한 뒤', paragraphs: ['주정차 과태료 고지는 지역에서 시스템을 구축한 뒤 전자송달에 동의하면 휴대전화로 받을 수 있습니다. 열람하지 않으면 종이 고지서가 발송됩니다.'] },
      { heading: '진료 방식의 변화', quote: '비대면진료가 오늘부터', paragraphs: ['비대면진료는 발표 당일부터 본격 시행됐습니다. 같은 증상으로 이전에 진료를 받았는지에 따라 지역과 처방 가능 기간에 차이가 있습니다.'] },
    ],
  };
  return newsDraftIssue(draft, source, '2026-12-24', undefined, date);
}

it.each(['주 정차 과태료는 모바일로 받아볼 수 있고, 비대면진료가 본격 시행됩니다.',
  '스마트폰 알림톡을 통해 고지서를 열람하고 납부할 수 있습니다.',
  '시스템 구축 후 동의 없이 주정차 과태료를 모바일로 받을 수 있습니다.',
  '주정차 과태료는 모바일로 받을 수 있습니다만 시스템 구축 후 동의해야 합니다.',
  '주정차 과태료 고지서를 스마트폰에서 조회할 수 있습니다.',
  '주정차 과태료 모바일 고지가 이미 가능합니다.'])('조건이 빠진 모바일 고지를 보류한다 %s', text => {
  expect(check(text)).toContain('전자고지');
});
it.each(['오늘부터', '어제부터', '내일부터'])('다른 날 발행할 때 %s를 그대로 쓰지 않는다', day => {
  expect(check('비대면진료가 ' + day + ' 본격 시행됩니다.')).toContain('발표일');
});
it('숫자 표기만 다르면 허용하고 누락과 단위 변경은 보류한다', () => {
  const percent = (unit: string) => check('사업용 자산을 20' + unit + ' 이상 잃은 경우입니다.', '2026-12-30', body + ' 자산 손실 20% 이상');
  expect(percent('퍼센트')).toBeNull();
  expect(percent('')).toContain('확인하지 못한 숫자');
  expect(percent('퍼센트포인트')).toContain('확인하지 못한 숫자');
});
it('시점과 조건이 명확한 표현 및 다른 서비스는 유지한다', () => {
  expect(check('비대면진료가 오늘부터 본격 시행됩니다.', '2026-12-24')).toBeNull();
  expect(check('주정차 과태료 모바일 고지는 시스템이 구축되면 전자송달에 동의한 뒤 이용할 수 있습니다.')).toBeNull();
  expect(check('비대면진료는 중개 앱으로 신청할 수 있습니다.')).toBeNull();
  expect(check('주정차 과태료는 모바일로 받아볼 수 있습니다.', '2026-12-30',
    body.replace('시스템을 구축하기로 했습니다. 시스템이 구축되면', '시스템을 구축했습니다. 이제'))).toBeNull();
});
