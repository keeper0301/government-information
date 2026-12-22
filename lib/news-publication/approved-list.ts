import { getNewsSnapshot } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { createAdminClient } from '@/lib/supabase/admin';
import reviews from './news-list-reviews-20261214.json';

// 이번에 원문을 재대조한 네 편만 허용합니다. 자동 작성 표시와 검색 제한은 그대로 둡니다.
const approved = new Map([
  ['148973472', reviews['policy-brief-148973472']],
  ['148973394', reviews['policy-brief-148973394']],
  ['148973020', reviews['policy-brief-148973020']],
  ['148973703', reviews['policy-brief-148973703']],
]);

export function matchesApprovedNews(article: EditorialNews, slug: string) {
  if (!article.automaticPublication || article.slug !== slug || !/^policy-brief-[0-9]{9}$/.test(slug)) return false;
  const expected = approved.get(slug.slice(-9));
  return !!expected && getNewsSnapshot(article) === expected;
}

export async function approvedNewsList(): Promise<EditorialNews[]> {
  try {
    const {data,error} = await createAdminClient().from('editorial_news_publications')
      .select('source_id,article,news_posts!inner(is_hidden)')
      .eq('status','published').eq('news_posts.is_hidden',false).in('source_id',[...approved.keys()]);
    if (error || !data) return [];
    const items = new Map<string, EditorialNews>();
    for (const row of data) {
      const article = row.article as EditorialNews;
      if (article && matchesApprovedNews(article, 'policy-brief-' + row.source_id))
        items.set(article.slug, article);
    }
    return [...items.values()].sort((a,b) => b.sourcePublishedAt.localeCompare(a.sourcePublishedAt)
      || a.slug.localeCompare(b.slug));
  } catch {
    // 조회 실패 시 기존 편집 글만 유지합니다.
    return [];
  }
}
