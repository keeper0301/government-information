import { describe, expect, it, vi } from 'vitest';
import { EDITORIAL_NEWS } from '@/lib/editorial-news-data';
import { searchPublishedNews } from '@/lib/news-publication/search';
import reviews from '@/lib/news-publication/news-list-reviews-20261214.json';
const snapshot = vi.hoisted(() => vi.fn());
const articleRows = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc, from: () => ({select() {return this}, eq(){return this}, or(){return this}, order(){return this}, range: articleRows, maybeSingle: articleRows}) }) }));
vi.mock('@/lib/news-publication/reviewed-list', () => ({
  loadReviewedListArticles: async () => { throw new Error('자동 발행 글을 공개 목록에 넣으면 안 됩니다'); },
}));
vi.mock('@/lib/editorial-news', async () => {
  const { EDITORIAL_NEWS } = await import('@/lib/editorial-news-data');
  const { getPublishedNewsReview } = await vi.importActual<typeof import('@/lib/editorial-news')>('@/lib/editorial-news');
  return { getNewsSnapshot: snapshot, getPublishedNewsReview, getPublishedNews: () => [EDITORIAL_NEWS[0]] };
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

it('온누리 교정본은 최초 발행과 공개 승인을 보존한다', async () => {
  const original = await vi.importActual<typeof import('@/lib/editorial-news')>('@/lib/editorial-news');
  const article = original.getPublishedNewsBySlug('onnuri-reform-shop-checklist-2026')!;
  expect(JSON.stringify(article.sections)).toContain('2026년 6월부터');
  expect(original.getPublishedNewsReview(article)?.publishedAt).toBe('2026-10-05T14:24:12Z');
});
it('연도 교정은 확인한 원본에만 적용하고 원문 제목과 주소는 유지한다', async () => {
  const { reviewedCopy } = await import('@/lib/news-publication/reviewed-copy');
  const article = { ...EDITORIAL_NEWS[0], slug: 'policy-brief-148978849', sourceTitle: '내년 1월부터 복지용 쌀',
    title: '내년 1월부터 복지용 쌀', question: '내년 신청은?', answer: '내년부터 공급합니다.',
    automaticPublication: { checkedAt: '2026-12-30', sourceHash: '확인' } };
  snapshot.mockReturnValue('c5cba16407c7707e38f30e5d1497aa8187d4c2e725d78f549548ec6302dd823f');
  expect(reviewedCopy(article)).toMatchObject({ slug: article.slug, sourceTitle: article.sourceTitle,
    sourceUrl: article.sourceUrl, title: '2027년 1월부터 복지용 쌀', question: '2027년 신청은?', answer: '2027년부터 공급합니다.' });
  snapshot.mockReturnValue('변경된 원본');
  expect(reviewedCopy(article)).toBeNull();
});

it('한은 기사 교정본만 목록과 상세에 남기고 다른 원본은 교정하지 않는다', async () => {
  const { canShowNews } = await import('@/lib/news-publication/approved-list');
  const { reviewedCopy } = await import('@/lib/news-publication/reviewed-copy');
  const slug = 'policy-brief-148978759';
  const article = { ...EDITORIAL_NEWS[0], slug, editorialCorrection: undefined,
    automaticPublication: { checkedAt: '2026-12-30', sourceHash: '검사' } };
  articleRows.mockResolvedValue({ data: [{ source_id: '148978759', article }] });
  snapshot.mockImplementation(a => a.editorialCorrection
    ? '04376338b5f915e442f0fba161cdedc4f67e56ef99e9fb7e239226a6835034ac'
    : '0acfef2a229f4e096127903cad540fcec1106f4f7bba6301994aa5751b92d08f');
  const copy = reviewedCopy(article);
  expect(copy?.answer).toContain('권고');
  expect(JSON.stringify(copy?.sections)).toContain('전자송달에 동의');
  expect(JSON.stringify(copy?.sections)).toContain('2026년 12월 24일');
  expect(JSON.stringify(copy?.sections)).not.toContain('오늘부터');
  expect((await searchPublishedNews({})).articles).toContainEqual(copy);
  expect(await canShowNews(copy!, slug)).toBe(true);
  expect(await canShowNews(article, slug)).toBe(false);
  snapshot.mockReturnValue('다른 원본');
  expect(reviewedCopy(article)).toBeNull();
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

it('신규 검수 기록과 사진이 일치하는 글만 추가하고 중복과 변조를 차단한다', async () => {
  const { listProof, PUBLIC_REVIEW } = await import('@/lib/news-publication/list-proof');
  const events = ['generation','draft','sourceState','facts','quality','contentDepth']
    .flatMap(stage => ['started','passed'].map(status => ({ stage, status, attempt: 1 })));
  const url = '/images/news/calculator.webp';
  const article = {...EDITORIAL_NEWS[0], slug:'policy-brief-148999111', title:'연금 지원 안내',
    answer:'2027년 신청 안내', sourceUrl:'https://www.korea.kr/news/policyNewsView.do?newsId=148999111',
    automaticPublication:{checkedAt:'2026-12-30T01:00:00Z',sourceHash:'a'.repeat(64)}};
  const proof = listProof(article, {status:'passed',events}, {status:'passed',url,
    checks:['','-480','-640'].map(size => ({path:url.replace('.webp',size+'.webp'),valid:true,status:200}))});
  const row = {source_id:'148999111',article,proof,review:PUBLIC_REVIEW};
  articleRows.mockResolvedValue({data:[row,row]});
  expect((await searchPublishedNews({})).articles[0].slug).toEqual(article.slug);
  for (const changed of [{review:null},{proof:null},{article:{...article,title:'다른 제목'}},{source_id:'148999112'}]) {
    articleRows.mockResolvedValue({data:[{...row,...changed}]});
    expect((await searchPublishedNews({})).allCount).toBe(1);
  }
});

it('새 발행에서 저장한 근거가 홈·목록·상세에 같이 반영되고 사진 변경 시 제외된다', async () => {
  const { runNewsPublication } = await import('@/lib/news-publication/run');
  const { canShowNews } = await import('@/lib/news-publication/approved-list');
  const { publicNewsArticles } = await import('@/lib/news-publication/search');
  const url = 'https://www.korea.kr/news/policyNewsView.do?newsId=148999112';
  const title = '청년 연금 지원';
  const events = ['generation','draft','sourceState','facts','quality','contentDepth']
    .flatMap(stage => ['started','passed'].map(status => ({ stage, status, attempt: 1 })));
  const source = await import('@/lib/news-publication/source');
  const generate = await import('@/lib/news-publication/generate');
  vi.spyOn(source,'readOfficialNews').mockResolvedValue({
    url, title, hash:'a'.repeat(64), body:'공식 원문', publishedAt:'2026-12-28',
  });
  vi.spyOn(generate,'generateVerifiedNews').mockResolvedValue({
    kind:'change',title,question:'대상은 누구인가요?',answer:'청년 대상입니다.',audience:'청년',
    sections:[{heading:'신청',paragraphs:['지원 내용입니다.'],quote:'공식 원문'}],
    reviewAudit:{status:'passed',events},
  } as Awaited<ReturnType<typeof generate.generateVerifiedNews>>);
  vi.stubEnv('GEMINI_API_KEY','시험');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{headers:{'content-type':'image/webp'}})));
  const candidate = {id:'후보',source_id:'148999112',source_url:url,title,published_at:'2026-12-28',updated_at:null};
  rpc.mockReset().mockResolvedValueOnce({data:candidate})
    .mockResolvedValueOnce({data:{...candidate,lease_token:'시험'}})
    .mockResolvedValueOnce({data:true}).mockResolvedValue({data:{stopReason:'no_candidates'}});
  try {
    expect(await runNewsPublication()).toMatchObject({attempted:1,published:1,held:0});
    expect(rpc.mock.calls[0]).toEqual(['screen_editorial_news',{p_mode:'preview'}]);
    expect(rpc.mock.calls[1]).toEqual(['screen_editorial_news',{p_mode:'claim',p_seen:candidate}]);
    expect(rpc.mock.calls[2][0]).toBe('finish_editorial_news');
    const saved = rpc.mock.calls[2][1];
    expect(saved.p_token).toBe('시험');
    const row = {source_id:saved.p_source_id,article:saved.p_article,
      review:saved.p_evidence.publicReview,proof:saved.p_evidence.listProof};
    articleRows.mockResolvedValue({data:[row]});
    expect((await publicNewsArticles())[0]).toEqual(row.article);
    expect((await searchPublishedNews({})).articles[0]).toEqual(row.article);
    articleRows.mockResolvedValue({data:row});
    expect(await canShowNews(row.article,row.article.slug)).toBe(true);
    expect(await canShowNews({...row.article,photoPolicy:'official-only'},row.article.slug)).toBe(false);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    articleRows.mockReset();
    rpc.mockReset();
  }
});
