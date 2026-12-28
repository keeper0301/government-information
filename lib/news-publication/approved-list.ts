import { getNewsSnapshot } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { createAdminClient } from '@/lib/supabase/admin';
import reviews from './news-list-reviews-20261214.json';
import { reviewedCopy } from './reviewed-copy';

// 목록과 상세에서 같은 교정본을 대조합니다. 자동 작성 표시와 검색 제한은 유지합니다.
const approved = new Map([
  ['148976913', 'ef604536314a3fe13c7064b07a7b59d347b6c93ac9c933f6c7249d3a6d62d522'],
  ['148978503', '0272e54bb18cf8712b54eaad5666b14596c89628a162d04fc27cd0a2c9abc1f7'],
  ['148977957', '85371c9bf8bb238457b4defdadbc580a15f12a22b91ad0c4e8e314735c2f6361'],
  ['148978205', 'b62c4854ae443187c34dd2253c29c9431ddbd6241dab84227edff2248a2dcf52'],
  ['148978010', '76d94c63feee6be7d4f310457ba5be1686d8f4cdbc921df5fb902729a86b181b'],
  ['148977410', 'fecd42de92cd7b9a1f5607cad1441365a2ad5a01bf28732e967dd17bbb02be8a'],
  ['148974822', 'f46a2170b242d79121e9711b4a841e6fe45e57e519f3f0fdf8cee7905104e15b'],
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
      const original = row.article as EditorialNews;
      const article = reviewedCopy(original) ?? original;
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
