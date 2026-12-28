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
  return { getNewsSnapshot: snapshot, getPublishedNewsReview: () => undefined, getPublishedNews: () => [EDITORIAL_NEWS[0]] };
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

it('12월 원본이 바뀌면 교정본을 사용하지 않는다', async () => {
  const { reviewedCopy } = await import('@/lib/news-publication/reviewed-copy');
  const article = {...EDITORIAL_NEWS[0], editorialCorrection: undefined, slug:'policy-brief-148976913', automaticPublication:{checkedAt:'2026-12-25',sourceHash:'검사'}};
  snapshot.mockReturnValue('1775b933ce5fca4e10b43ac55aba6362b8e36d50badb2c322a1047bf72dd3941');
  expect(reviewedCopy(article)?.classification?.benefits).toContain('문화');
  snapshot.mockReturnValue('변경');
  expect(reviewedCopy(article)).toBeNull();
});

it('청소년 디지털 안전에만 대화 자료사진을 연결하고 공식 사진 전용은 유지한다', async () => {
  const { getEditorialNewsPhoto } = await import('@/lib/editorial-news-images');
  const article = {slug:'policy-brief-148977158',title:'청소년 디지털 안전 포럼'};
  expect(getEditorialNewsPhoto(article)?.url).toContain('mobile-chat');
  expect(getEditorialNewsPhoto({...article,photoPolicy:'official-only'})).toBeNull();
  expect(getEditorialNewsPhoto({...article,title:'청소년 진로 포럼'})).toBeNull();
});

it('같은 교정본만 목록과 상세에 허용하고 원본이나 잘못된 번호는 거절한다', async () => {
  const { matchesApprovedNews } = await import('@/lib/news-publication/approved-list');
  const article = {...EDITORIAL_NEWS[0], editorialCorrection: undefined, slug:'policy-brief-148976913',
    automaticPublication:{checkedAt:'2026-12-25',sourceHash:'검사'}};
  const data = [{source_id:'148976913',article}, {source_id:'148978503',article}];
  articleRows.mockResolvedValue({data});
  snapshot.mockImplementation(a => a.editorialCorrection
    ? 'ef604536314a3fe13c7064b07a7b59d347b6c93ac9c933f6c7249d3a6d62d522'
    : '1775b933ce5fca4e10b43ac55aba6362b8e36d50badb2c322a1047bf72dd3941');
  const result = await searchPublishedNews({});
  expect(result.allCount).toBe(2);
  expect(result.articles[0].slug).toBe(article.slug);
  expect(matchesApprovedNews(result.articles[0],article.slug)).toBe(true);
  expect(matchesApprovedNews(article,article.slug)).toBe(false);
  snapshot.mockReturnValue('교정 이후 변경');
  expect((await searchPublishedNews({})).articles).toEqual([EDITORIAL_NEWS[0]]);
});
