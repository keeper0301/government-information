import { describe, expect, it, vi } from 'vitest';
import { loadReviewedListArticles } from '@/lib/news-publication/reviewed-list';
import reviews from '@/lib/news-publication/news-list-reviews-20261214.json';

const query = vi.hoisted(() => ({
  select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range: vi.fn(),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => query }) }));
vi.mock('@/lib/editorial-news', () => ({ getNewsSnapshot: (article: { hash: string }) => article.hash }));

describe('원문 대조를 마친 기사 목록', () => {
  it('공개 중이며 검수 당시와 같은 기사만 허용한다', async () => {
    const [slug, hash] = Object.entries(reviews)[0];
    const source_id = slug.slice(13);
    const article = { slug, hash, automaticPublication: {} };
    query.range.mockResolvedValueOnce({ data: [
      { source_id, article },
      { source_id, article: { ...article, hash: '본문 변경' } },
      { source_id: '000000000', article: { ...article, slug: 'policy-brief-000000000' } },
      { source_id: '000000000', article },
    ] });
    expect(await loadReviewedListArticles()).toEqual([article]);
    expect(query.eq).toHaveBeenCalledWith('status', 'published');
    expect(query.eq).toHaveBeenCalledWith('news_posts.is_hidden', false);
  });

  it('조회 실패 시 자동 기사를 추가하지 않는다', async () => {
    query.range.mockRejectedValueOnce(new Error('연결 실패'));
    expect(await loadReviewedListArticles()).toEqual([]);
  });
});
