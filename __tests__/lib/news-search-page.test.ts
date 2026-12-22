import { describe, expect, it, vi } from 'vitest';
import { EDITORIAL_NEWS } from '@/lib/editorial-news-data';
import { searchPublishedNews } from '@/lib/news-publication/search';
import reviews from '@/lib/news-publication/news-list-reviews-20261214.json';
const snapshot = vi.hoisted(() => vi.fn());
const articleRows = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc, from: () => ({select() {return this}, eq(){return this}, in: articleRows}) }) }));
vi.mock('@/lib/news-publication/reviewed-list', () => ({
  loadReviewedListArticles: async () => { throw new Error('자동 발행 글을 공개 목록에 넣으면 안 됩니다'); },
}));
vi.mock('@/lib/editorial-news', async () => {
  const { EDITORIAL_NEWS } = await import('@/lib/editorial-news-data');
  return { getNewsSnapshot: snapshot, getPublishedNews: () => [EDITORIAL_NEWS[0]] };
});

describe('공개 뉴스 검색', () => {
  it('자동 발행 글은 공개 목록에 섞지 않는다', async () => {
    const result = await searchPublishedNews({ q: '고유기사' });
    expect(rpc).not.toHaveBeenCalled();
    expect(result.articles.every(row => !/^policy-brief-\d{9}$/.test(row.slug))).toBe(true);
    expect(result.allCount).toBe(1);
  });
  it('검수된 편집 글만 한 화면에 담고 범위를 벗어난 페이지는 마지막 페이지로 맞춘다', async () => {
    expect((await searchPublishedNews({})).articles).toEqual([EDITORIAL_NEWS[0]]);
    expect((await searchPublishedNews({}, '3')).articles).toEqual([EDITORIAL_NEWS[0]]);
    expect((await searchPublishedNews({}, '3')).page).toBe(1);
  });
  it('잘못된 페이지 번호는 첫 페이지로 정리하고 검수 글을 유지한다', async () => {
    const result = await searchPublishedNews({}, '-5');
    expect(result.unavailable).toBeUndefined();
    expect(result.page).toBe(1);
    expect(result.articles).toHaveLength(1);
  });
});
it('원문 검수값이 일치하는 네 편만 목록에 추가하고 변조·미승인 글은 제외한다', async () => {
  const ids = ['148973472','148973394','148973020','148973703','148973216'];
  const data = ids.map(source_id => ({source_id, article: {...EDITORIAL_NEWS[0], slug:'policy-brief-'+source_id,
    automaticPublication:{checkedAt:'2026-12-14',sourceHash:'검사'}}}));
  articleRows.mockResolvedValue({data});
  snapshot.mockImplementation((a: {slug:keyof typeof reviews}) => reviews[a.slug]);
  const {matchesApprovedNews} = await import('@/lib/news-publication/approved-list');
  expect((await searchPublishedNews({})).allCount).toBe(5);
  const first = data[0].article;
  expect(matchesApprovedNews(first,first.slug)).toBe(true);
  expect(matchesApprovedNews(first,data[1].article.slug)).toBe(false);
  snapshot.mockReturnValue('수정된 본문');
  expect((await searchPublishedNews({})).allCount).toBe(1);
  articleRows.mockResolvedValue({error:true});
  expect((await searchPublishedNews({})).allCount).toBe(1);
});
