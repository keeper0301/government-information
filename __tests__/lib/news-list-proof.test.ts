import { expect, it } from 'vitest';
import { listProof, matchesProof } from '@/lib/news-publication/list-proof';
import type { EditorialNews } from '@/lib/editorial-news-data';

const article = { slug: 'policy-brief-148999111', title: '연금 지원', answer: '지원 내용',
  sourceUrl: 'https://www.korea.kr/news/policyNewsView.do?newsId=148999111',
  automaticPublication: { sourceHash: 'a'.repeat(64) } } as EditorialNews;
const events = ['generation','draft','sourceState','facts','quality','contentDepth']
  .flatMap(stage => ['started','passed'].map(status => ({ stage, status, attempt: 1 })));
const audit = { status: 'passed', events };
const url = '/images/news/calculator.webp';
const photo = { status: 'passed', url, checks: ['', '-480', '-640'].map(size =>
  ({ path: url.replace('.webp', size+'.webp'), valid: true, status: 200 })) };

it('검수본의 키 순서만 달라져도 유지하며 본문이나 원문 변경은 제외한다', () => {
  const proof = listProof(article, audit, photo);
  expect(proof).toBeTruthy();
  expect(matchesProof({ title: article.title, ...JSON.parse(JSON.stringify(article)) }, proof)).toBe(true);
  expect(matchesProof({ ...article, answer: '변경' }, proof)).toBe(false);
  expect(matchesProof({ ...article, sourceUrl: 'https://example.com' }, proof)).toBe(false);
});
it('재작성 전 통과, 단계 누락, 사진 누락을 허용하지 않는다', () => {
  expect(listProof(article, { ...audit, events: events.slice(0,-1) }, photo)).toBeNull();
  expect(listProof(article, { ...audit, events: [...events, { ...events[0], attempt: 2 }] }, photo)).toBeNull();
  expect(listProof(article, audit, { ...photo, checks: photo.checks.slice(1) })).toBeNull();
  expect(matchesProof(article, null)).toBe(false);
});
