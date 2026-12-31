import { getNewsSnapshot } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { createAdminClient } from '@/lib/supabase/admin';
import reviews from './news-list-reviews-20261214.json';
import { matchesProof, publicationIssue, PUBLIC_REVIEW } from './list-proof';
import { reviewedCopy } from './reviewed-copy';

// 목록과 상세에서 같은 교정본을 대조합니다. 자동 작성 표시와 검색 제한은 유지합니다.
const approved = new Map([
  ['148977158', '3ce07cd29d76f300292dfcc077da288defa14b93d90996e8ceec294ec4f56e3a'],
  ['148977311', '4ca8db8e26b74eb138f33aa76c1fcebb45b652db1420e82ec23a5c0c6b218a6f'],
  ['148977736', '0656ea4ac0268120c659d133c491077f09f8423bf01266163c176df4bc6315a2'],
  ['148978740', '39886a34804395eaafa3470d64f73a8fec9a44b98f6faa5f05699f99dba3f00e'],
  ['148978849', '6c6acf4602458829aeb502fceefb873a2a9c585326f7611c67073bfad0705a6f'],
  ['148978943', 'e31347f0926489806ed1c72d1063e493e08528278a01b2d4f7a30fb71ff0ea0c'],
  ['148978759', '04376338b5f915e442f0fba161cdedc4f67e56ef99e9fb7e239226a6835034ac'],
  ['148977065', '1424a6859193130abfaf8ec677321177fd0aaba52435295265fbcbc0f249bd6a'],
  ['148977128', 'c582f171037f9db1d330fd7d7530c14a11c817b4a4d898802a0ddf742c84a69e'],
  ['148976184', 'e9b7b62b7e5bc324bf0545e14fa1a76984435f5abec9726635b0a4893109ee73'],
  ['148976227', '6303cbbb57de4071a53e6cfbd9d8929e166a5e77c46be8ad81fc2eb2b14286c5'],
  ['148976475', 'ae2be0458dfb9b37134f1e889bebe17ff957561af40ca02882b65fb1f8f319a7'],
  ['148975793', 'a502312e9d5884c7de4e0bce5dc3f89200765c603792789d74194e1480de38e1'],
  ['148974391', 'a8c18a27fe6d5759fb5ecea91be4430cf12f55202608d95f8365d197e111dd0e'],
  ['148974473', '4e99fbf7a961de53e4b3aa84e277285beef2fffd7a3ed138debf70fe40766866'],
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

// 교정한 기존 기사는 새 검수 경로로 우회할 수 없습니다.
function verifiedNew(article: EditorialNews, slug: string, proof: unknown, review: unknown) {
  return review === PUBLIC_REVIEW && article.slug === slug && /^policy-brief-[0-9]{9}$/.test(slug)
    && !approved.has(slug.slice(-9)) && matchesProof(article, proof) && !publicationIssue(article);
}

const evidence = 'proof:evidence->>listProof,review:evidence->>publicReview,news_posts!inner(is_hidden)';

export async function canShowNews(article: EditorialNews, slug: string) {
  if (approved.has(slug.slice(-9))) return matchesApprovedNews(article, slug);
  try {
    const { data, error } = await createAdminClient().from('editorial_news_publications')
      .select(evidence).eq('source_id', slug.slice(-9)).eq('status','published')
      .eq('news_posts.is_hidden',false).maybeSingle();
    return !error && !!data && verifiedNew(article, slug, data.proof, data.review);
  } catch { return false; }
}

export async function approvedNewsList(): Promise<EditorialNews[]> {
  try {
    const admin = createAdminClient();
    const items = new Map<string, EditorialNews>();
    const filter = 'source_id.in.(' + [...approved.keys()].join(',') + '),evidence->>publicReview.eq.' + PUBLIC_REVIEW;
    for (let offset = 0; ; offset += 100) {
      const {data,error} = await admin.from('editorial_news_publications')
        .select('source_id,article,proof:evidence->>listProof,review:evidence->>publicReview,news_posts!inner(is_hidden)')
        .eq('status','published').eq('news_posts.is_hidden',false).or(filter)
        .order('published_at', {ascending:false}).order('source_id').range(offset,offset+99);
      if (error || !data) return [];
      for (const row of data) {
        const original = row.article as EditorialNews;
        const slug = 'policy-brief-' + row.source_id;
        if (!original?.automaticPublication || original.slug !== slug) continue;
        const article = reviewedCopy(original) ?? original;
        if (matchesApprovedNews(article,slug) || verifiedNew(article,slug,row.proof,row.review))
          items.set(slug, article);
      }
      if (data.length < 100) break;
    }
    return [...items.values()].sort((a,b) => b.sourcePublishedAt.localeCompare(a.sourcePublishedAt)
      || a.slug.localeCompare(b.slug));
  } catch {
    // 조회 실패 시 기존 편집 글만 유지합니다.
    return [];
  }
}
