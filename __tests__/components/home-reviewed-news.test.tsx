// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { HomeEditorialShell } from '@/components/home-editorial-shell';

const rows = vi.hoisted(() => vi.fn());
vi.mock('@/lib/adsense-review-mode', () => ({ ADSENSE_REVIEW_MODE: false }));
vi.mock('@/components/home-member-local', () => ({ HomeMemberLocal: () => null }));
vi.mock('@/components/home-policy-finder', () => ({ HomePolicyFinder: () => null }));
vi.mock('@/components/home-target-cards', () => ({ HomeTargetCards: () => null }));
vi.mock('@/lib/policy-guides', () => ({ getGuides: async () => [] }));
vi.mock('@/lib/editorial-news', () => ({ getPublishedNews: () => [] }));
vi.mock('@/lib/news-publication/search', () => ({ publicNewsArticles: rows }));
vi.mock('@/components/news/editorial-news-pages', () => ({
  EditorialNewsCards: ({ articles }: {articles: string[]}) => articles.join(' '),
}));

it('홈에는 공개 목록의 앞 세 편만 노출하고 한 편이어도 전체 보기를 유지한다', async () => {
  rows.mockResolvedValueOnce(['첫글','둘째글','셋째글','넷째글']).mockResolvedValueOnce(['첫글']);
  const html = renderToStaticMarkup(await HomeEditorialShell());
  expect(html).toContain('첫글 둘째글 셋째글');
  expect(html).not.toContain('넷째글');
  expect(renderToStaticMarkup(await HomeEditorialShell())).toContain('href="/news"');
});
