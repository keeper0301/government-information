import { describe, expect, it, vi } from 'vitest';
import { EDITORIAL_NEWS } from '@/lib/editorial-news-data';
import { searchPublishedNews } from '@/lib/news-publication/search';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock('@/lib/news-publication/reviewed-list', () => ({
  loadReviewedListArticles: async () => { throw new Error('자동 발행 글을 공개 목록에 넣으면 안 됩니다'); },
}));
vi.mock('@/lib/editorial-news', async () => {
  const { EDITORIAL_NEWS } = await import('@/lib/editorial-news-data');
  return { getPublishedNews: () => [EDITORIAL_NEWS[0]] };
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
