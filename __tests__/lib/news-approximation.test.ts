import { expect, it } from 'vitest';
import { restoreSourceAmounts } from '@/lib/news-publication/source-amounts';
import { countNotationIssue, restoreApproximateCounts } from '@/lib/news-publication/count-notation';

it('빠진 근삿값만 복원하며 검증용 인용문은 바꾸지 않는다', () => {
  const source = '신고 약 6만 8000건, 처리 2000여 건';
  const input = { answer: '신고 6만 8000건', sections: [{ paragraphs: ['처리 2000건'], quote: '2000건' }] };
  expect(countNotationIssue(input.answer, source)).toBeTruthy();
  expect(restoreSourceAmounts(input, source)).toMatchObject({
    answer: '신고 약 6만 8000건', sections: [{ paragraphs: ['처리 2000여 건'], quote: '2000건' }],
  });
  expect(input.answer).toBe('신고 6만 8000건');
});
it.each([
  ['5건', '예약 5건'], ['5건', '약 5건과 5건'], ['5건', '약 5건 이상'],
  ['5건 이하', '약 5건'], ['3~5건', '약 5건'], ['5건', '약 15건'], ['5건', '약 5~7건'],
  ['5건', '5건 이상'], ['-5건', '약 5건'], ['5건', '약 5건과 5여 건'],
])('불명확한 초안 %s을 원문 %s로 추측 수정하지 않는다', (draft, source) => {
  expect(restoreApproximateCounts(draft, source)).toBe(draft);
});
