import { getNewsSnapshot } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { createAdminClient } from '@/lib/supabase/admin';
import reviews from './news-list-reviews-20261214.json';
import { matchesProof } from './list-proof';
import { reviewedCopy } from './reviewed-copy';

// 검색엔진 승인은 별도입니다. 기존 검수본과 신규 검수 지문이 일치하는 글만 읽습니다.
export async function loadReviewedListArticles(): Promise<EditorialNews[]> {
  const result: EditorialNews[] = [];
  try {
    const admin = createAdminClient();
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await admin.from('editorial_news_publications')
        .select('source_id, article, proof:evidence->>listProof, news_posts!inner(is_hidden)')
        .eq('status', 'published').eq('news_posts.is_hidden', false)
        .order('published_at', { ascending: false }).order('source_id').range(offset, offset + 99);
      if (error || !data) return [];
      for (const row of data) {
        const article = row.article as EditorialNews;
        const slug = 'policy-brief-' + row.source_id;
        if (!article?.automaticPublication || article.slug !== slug || !/^policy-brief-\d{9}$/.test(slug)) continue;
        if (Object.hasOwn(reviews, slug)) {
          if (getNewsSnapshot(article) === reviews[slug as keyof typeof reviews]) result.push(article);
          continue;
        }
        const copy = reviewedCopy(article);
        if (copy) result.push(copy);
        else if (matchesProof(article, row.proof)) result.push(article);
      }
      if (data.length < 100) return result;
    }
  } catch { return []; }
}
