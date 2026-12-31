import { expect, it } from 'vitest';
import { sourceContextIssue } from '@/lib/news-publication/source-context';

const source = '성폭력범죄의 처벌 등에 관한 특례법 위반 소년보호사건은 1060건에서 2257건으로 늘었다. ' +
  '아동·청소년의 성보호에 관한 법률 위반 사건도 725건에서 1877건으로 늘었다. 전체 청소년 범죄 발생률과 동일한 지표는 아니다. ' +
  '포럼 발표 자료가 대학 입시 AI 활용 규정을 직접 다룬 것은 아니다.';
const stats = '성폭력처벌법 위반 소년보호사건은 2257건, 청소년성보호법 위반은 1877건입니다. 전체 청소년 범죄율을 뜻하지 않습니다.';
const note = '포럼에서 입시 규정을 직접 다루지 않았습니다. 기자가 덧붙인 해설입니다.';
const review = (text: string, title = '청소년 안전') => sourceContextIssue({
  title, answer: '', question: '', audience: '', sections: [{ heading: '안내', paragraphs: [text] }],
}, source);

it('통계별 법 이름과 해석 한계를 빠뜨리면 보류한다', () => {
  expect(review('특례법 위반 소년보호사건 2257건, 관련 법률 위반 1877건')).toBeTruthy();
  expect(review(stats.split('.')[0])).toBeTruthy();
  expect(review(stats.replace('청소년성보호법', '다른 법률'))).toBeTruthy();
  expect(review(stats)).toBeNull();
});

it('입시 해설을 공식 발표처럼 쓰거나 제목에서 과장하면 보류한다', () => {
  expect(review('입시 공정성이 주요 과제로 부각됐습니다.')).toBeTruthy();
  expect(review(note, '포럼에서 입시 규정을 발표했습니다')).toBeTruthy();
  expect(review(stats + note)).toBeNull();
  expect(review('디지털 안전을 위해 협력했습니다.')).toBeNull();
});

it('다른 문단의 경고로 잘못된 통계 해석을 통과시키지 않는다', () => {
  expect(review(stats, '전체 청소년 범죄율이 2.1배 증가했습니다')).toBeTruthy();
  expect(review(stats.replace('뜻하지 않습니다', '의미하며 감소하지 않았습니다'))).toBeTruthy();
  expect(review('기자가 덧붙인 해설에서 포럼이 입시 규정을 확정했다고 썼습니다.')).toBeTruthy();
});
