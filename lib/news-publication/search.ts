import { approvedNewsList } from './approved-list';
import { getPublishedNews } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { filterEditorialNews, normalizeNewsFilters, type NewsFilters } from '@/lib/editorial-news-filters';
import { BENEFIT_TAGS } from '@/lib/tags/taxonomy';

export const NEWS_PAGE_SIZE = 12;
export interface NewsSearchPage {
  articles: EditorialNews[]; total: number; allCount: number; page: number;
  counts: Record<string, number>; unavailable?: boolean;
}

// 일반 편집 글과 원문 재검수본만 합쳐서 검색합니다.
export async function searchPublishedNews(filters: NewsFilters, pageInput?: string): Promise<NewsSearchPage> {
  const selected = normalizeNewsFilters(filters);
  const requested = /^\d{1,8}$/.test(pageInput ?? '') ? Math.max(1, Number(pageInput)) : 1;
  const existing = getPublishedNews().filter(article => !article.automaticPublication && !/^policy-brief-\d{9}$/.test(article.slug));
  existing.unshift(...await approvedNewsList());
  const matched = filterEditorialNews(existing, selected);
  const counts = Object.fromEntries(BENEFIT_TAGS.map(benefit => [benefit, filterEditorialNews(existing, { ...selected, benefit }).length]));
  const pages = Math.max(1, Math.ceil(matched.length / NEWS_PAGE_SIZE) || 1);
  const page = Math.max(1, Math.min(requested, pages));
  return {
    articles: matched.slice((page - 1) * NEWS_PAGE_SIZE, page * NEWS_PAGE_SIZE),
    total: matched.length, allCount: existing.length, page, counts,
  };
}
