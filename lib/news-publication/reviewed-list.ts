import { getNewsSnapshot } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { createAdminClient } from '@/lib/supabase/admin';
import reviews from './news-list-reviews-20261214.json';

// 12월 14일 공식 원문과 대조한 글에만 목록 노출을 허용합니다. 검색엔진 승인은 별도입니다.
export async function loadReviewedListArticles(): Promise<EditorialNews[]> {
  const ids = Object.keys(reviews).map(slug => slug.slice('policy-brief-'.length));
  try {
    const { data, error } = await createAdminClient().from('editorial_news_publications')
      .select('source_id, article, news_posts!inner(is_hidden)')
      .in('source_id', ids).eq('status', 'published').eq('news_posts.is_hidden', false)
      .order('published_at', { ascending: false });
    if (error) return [];

    // 제목·본문·출처 등 검수한 내용이 달라지면 다시 확인할 때까지 제외합니다.
    return (data ?? []).flatMap(row => {
      const article = row.article as EditorialNews;
      const slug = 'policy-brief-' + row.source_id;
      if (!article?.automaticPublication || article.slug !== slug || !Object.hasOwn(reviews, slug)) return [];
      return getNewsSnapshot(article) === reviews[slug as keyof typeof reviews] ? [article] : [];
    });
  } catch {
    // 조회가 안 돼도 기존 편집 기사는 계속 표시합니다.
    return [];
  }
}
