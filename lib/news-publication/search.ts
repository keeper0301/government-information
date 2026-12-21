import { getPublishedNews } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { filterEditorialNews, normalizeNewsFilters, type NewsFilters } from '@/lib/editorial-news-filters';
import { BENEFIT_TAGS } from '@/lib/tags/taxonomy';

export const NEWS_PAGE_SIZE = 12;
export interface NewsSearchPage {
  articles: EditorialNews[]; total: number; allCount: number; page: number;
  counts: Record<string, number>; unavailable?: boolean;
}

// 공개 목록은 사람이 검수한 편집 글만 담습니다.
// 자동 작성 글은 주소가 있어도 목록에 넣지 않습니다. 검수자가 목록을 따라가면
// "자동 작성 후 기계적으로 대조한 글"이 사이트 본문으로 보이기 때문입니다.
export async function searchPublishedNews(filters: NewsFilters, pageInput?: string): Promise<NewsSearchPage> {
  const selected = normalizeNewsFilters(filters);
  const requested = /^\d{1,8}$/.test(pageInput ?? '') ? Math.max(1, Number(pageInput)) : 1;
  const existing = getPublishedNews().filter(article => !article.automaticPublication && !/^policy-brief-\d{9}$/.test(article.slug));
  const matched = filterEditorialNews(existing, selected);
  const counts = Object.fromEntries(BENEFIT_TAGS.map(benefit => [benefit, filterEditorialNews(existing, { ...selected, benefit }).length]));
  const pages = Math.max(1, Math.ceil(matched.length / NEWS_PAGE_SIZE) || 1);
  const page = Math.max(1, Math.min(requested, pages));
  return {
    articles: matched.slice((page - 1) * NEWS_PAGE_SIZE, page * NEWS_PAGE_SIZE),
    total: matched.length, allCount: existing.length, page, counts,
  };
}
