import { expect, it } from 'vitest';
import { combinedRetryGuidance, newsRetryGuidance } from '@/lib/news-publication/retry-guidance';
import { collectSourceFacts, prepareSourceDraft } from '@/lib/news-publication/source-facts';
import type { NewsDraft } from '@/lib/news-publication/validation';

// 실제 기사의 개인 식별 정보 대신 가상의 인터뷰를 사용합니다.
const intro = '참여자 김가람(42세, 가상시 가람동) 씨는 센터에서 결과를 확인했다.';
const copy = '측정 결과를 받아 보니 매일 걷는 시간을 조금씩 늘리고 근력 운동을 꾸준히 하면서 몸의 변화를 다시 확인하고 싶었습니다.';
const quotes = [intro, copy];
const body = quotes.join(' ');
const draft = {
  kind: 'report' as const, title: '체력 측정에 참여한 주민들', question: '측정 뒤에는 무엇이 달라졌나요?',
  answer: '김가람 씨는 자신의 결과를 확인했습니다.', audience: '센터를 이용하는 주민',
  sections: ['체력 측정 순서', '참여자가 밝힌 변화', '다음 측정 계획'].map((heading, index) => ({
    heading, quote: copy, quoteIndex: 1, caseIndex: -1,
    paragraphs: [index === 1 ? copy : '주민들이 운동 계획을 정했습니다.'],
  })),
};
const issue = prepareSourceDraft(draft, collectSourceFacts(body, quotes), quotes).issue ?? '';
const guide = (value: NewsDraft) => combinedRetryGuidance(issue, value, body);

it('개인정보로 먼저 보류돼도 공개 문장의 중복 위치를 함께 안내한다', () => {
  expect(issue).toContain('개인정보');
  const result = newsRetryGuidance(issue, [-1, 0]) + guide(draft);
  expect(result).toContain('실명');
  expect(result).toContain('원문 중복 위치: 2부 1문단');
  expect(result).not.toMatch(/김가람|42|가람동|측정 결과를 받아/);
});

it('문단 경계에 걸친 중복은 두 위치를 표시하고 내부 인용문은 제외한다', () => {
  const parts = copy.split(' 늘리고 ');
  const sections = draft.sections.map(section => ({ ...section, paragraphs: ['다시 작성한 문장입니다.'] }));
  expect(guide({ ...draft, sections })).toBe('');
  sections[0].paragraphs = [parts[0], '늘리고 ' + parts[1]];
  expect(guide({ ...draft, sections })).toContain('1부 1문단, 1부 2문단');
});

it('개인정보 보류 때도 50자 경계와 무관한 오류의 처리 방식을 유지한다', () => {
  const sections = draft.sections.slice(0, 1);
  // 문장 앞뒤의 공백이 원문과 함께 일치하지 않도록 경계를 분리합니다.
  const answer = (length: number) => '“' + copy.slice(0, length) + '”';
  expect(guide({ ...draft, sections, answer: answer(49) })).toBe('');
  expect(guide({ ...draft, sections, answer: answer(50) })).toContain('핵심 답변');
  expect(combinedRetryGuidance('인용문 오류', draft, body)).toBe('');
});

it('제목이 누락된 응답에서도 개인정보 안내를 방해하지 않는다', () => {
  const incomplete = { ...draft, title: undefined } as unknown as NewsDraft;
  expect(guide(incomplete)).toBe('');
  expect(newsRetryGuidance(issue, [-1, 0])).toContain('실명');
});
