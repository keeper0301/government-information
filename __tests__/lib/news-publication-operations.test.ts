import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { checkNewsPhoto } from '@/lib/news-publication/photo-check';
import { queueStatusLabel, sharedNewsFailure, nextNewsRun } from '@/lib/news-publication/queue-status';
import { newsFollowupReasons, compareNewsSource } from '@/lib/news-publication/followup';
import { newsRetryGuidance } from '@/lib/news-publication/retry-guidance';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { classifyEditorialNews } from '@/lib/news-publication/classification';
import { publicNewsArticles } from '@/lib/news-publication/search';
import { GET } from '@/app/api/cron/editorial-news-publish/route';

const job = vi.hoisted(() => ({ rpc: vi.fn(), save: vi.fn(), read: vi.fn(), generate: vi.fn() }));
vi.mock('@/lib/news-publication/generate', () => ({ generateVerifiedNews: job.generate }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/cron-auth', () => ({ authorizeCronRequest: () => null }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: job.rpc }) }));
vi.mock('@/lib/news-publication/source', () => ({ readOfficialNews: job.read }));
vi.mock('@/lib/news-publication/run-log', async original => ({
  ...await original<typeof import('@/lib/news-publication/run-log')>(), saveNewsRun: job.save,
}));

vi.mock('@/lib/news-publication/search', () => ({ publicNewsArticles: vi.fn(async () => []) }));

const article: EditorialNews = { slug: '검사용', title: '한복문화주간 행사', answer: '행사 예정 안내', checkedAt: '2026-10-20',
  question: '무엇을 확인하나요?', audience: '독자', sourceAgency: '공식 기관', sourceTitle: '공식 제목',
  sourceUrl: 'https://www.korea.kr/news/policyNewsView.do?newsId=148973768', sourcePublishedAt: '2026-10-19',
  updatedAt: '2026-10-20', guideSlug: '',
  sections: [], classification: { benefits: ['문화'], regions: ['unclassified'] } };
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); vi.clearAllMocks(); });
it.each([
  ['2026-12-30T23:10:00Z', 'expiry'], ['2026-12-31T00:00:00Z', 'expiry'],
  ['2026-12-31T02:10:00Z', 'regular'], ['2026-12-31T08:10:00Z', 'regular'],
])('예약 시각 %s에는 한 종류의 후보만 조회하고 짧은 기사는 한도에서 제외한다', async (time, mode) => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(time));
  vi.stubEnv('GEMINI_API_KEY', '시험용');
  const rpc = mode === 'expiry' ? 'screen_expiring_editorial_news' : 'screen_editorial_news';
  const candidate = { source_id: '148978745', source_url: 'https://www.korea.kr/news/policyNewsView.do?newsId=148978745' };
  job.read.mockRejectedValueOnce(new Error('공식 기사 본문이 700자 미만입니다.'));
  job.rpc.mockResolvedValueOnce({ data: candidate }).mockResolvedValueOnce({ data: { skipped: true } })
    .mockResolvedValueOnce({ data: { stopReason: 'no_candidates' } });
  job.save.mockResolvedValueOnce(true);
  const response = await GET(new Request('https://www.keepioo.com/api/cron/editorial-news-publish'));
  expect(await response.json()).toMatchObject({ attempted: 0, published: 0, shortSources: [candidate.source_id] });
  expect(job.save).toHaveBeenCalledWith(expect.objectContaining({ mode, stopReason: 'no_candidates' }));
  expect(job.rpc.mock.calls.map(([name, args]) => [name, args.p_mode])).toEqual([
    [rpc, 'preview'], [rpc, 'short'], [rpc, 'preview'],
  ]);
});
it.each([false, true])('만료 전 재검수는 전체 검사를 거치고 기한을 넘기면 공개하지 않는다: %s', async expired => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-30T23:10:00Z'));
  vi.stubEnv('GEMINI_API_KEY', '시험용');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { headers: { 'content-type': 'image/webp' } })));
  const row = { id: '기사', source_id: '148973768', source_url: article.sourceUrl, published_at: '2026-12-24T00:00:00Z' };
  job.rpc.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: { ...row, lease_token: '시험' } })
    .mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: { stopReason: 'no_candidates' } });
  job.read.mockResolvedValue({ title: article.title, url: article.sourceUrl, body: '공식 원문', hash: '동일', publishedAt: '2026-12-24' });
  const events = ['generation', 'draft', 'sourceState', 'facts', 'quality', 'contentDepth']
    .flatMap(stage => ['started', 'passed'].map(status => ({ stage, status, attempt: 1 })));
  job.generate.mockImplementationOnce(async () => {
    if (expired) vi.setSystemTime(new Date('2026-12-31T00:00:00Z'));
    return { ...article, reviewAudit: { status: 'passed', events } };
  });
  const response = await GET(new Request('https://www.keepioo.com/api/cron/editorial-news-publish'));
  expect(await response.json()).toMatchObject({ attempted: 1, published: expired ? 0 : 1, held: expired ? 1 : 0 });
  expect(job.read).toHaveBeenCalledTimes(2);
  expect(job.generate).toHaveBeenCalledTimes(1);
  expect(job.rpc.mock.calls[1][0]).toBe('screen_expiring_editorial_news');
  expect(job.rpc.mock.calls[2][0]).toBe('finish_editorial_news');
  expect(job.rpc.mock.calls[2][1].p_article).toEqual(expired ? null : expect.objectContaining({ slug: 'policy-brief-148973768' }));
});
it('같은 사진을 쓰는 다른 공개 글만 기록하고 발행을 막지 않는다', async () => {
  const candidate = { ...article, slug: 'policy-brief-148990001' };
  const other = { ...article, slug: 'policy-brief-148990002', title: '한복 문화 행사' };
  vi.mocked(publicNewsArticles).mockResolvedValueOnce([candidate, other, other,
    { ...article, slug: 'another', title: '금융 안내' }]);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { headers: { 'content-type': 'image/webp' } })));
  expect(await checkNewsPhoto(candidate)).toMatchObject({
    status: 'passed', reason: null, duplicateSlugs: [other.slug],
  });
});
it('중복 없음과 조회 실패를 구분하며 둘 다 정상 사진을 보류하지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { headers: { 'content-type': 'image/webp' } })));
  vi.mocked(publicNewsArticles).mockResolvedValueOnce([{ ...article, slug: 'policy-brief-148990003', title: '주택 공급' }])
    .mockRejectedValueOnce(new Error('내부 오류')).mockResolvedValueOnce([]);
  expect(await checkNewsPhoto(article)).toMatchObject({ status: 'passed', duplicateSlugs: [] });
  for (let i = 0; i < 2; i++) expect(await checkNewsPhoto(article)).toMatchObject({ status: 'passed', duplicateSlugs: null });
});
it('목록 조회가 끝나지 않아도 2초 뒤 사진 검사 결과를 반환한다', async () => {
  vi.useFakeTimers();
  try {
    vi.mocked(publicNewsArticles).mockImplementationOnce(() => new Promise(() => {}));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { headers: { 'content-type': 'image/webp' } })));
    const result = checkNewsPhoto(article);
    await vi.advanceTimersByTimeAsync(2001);
    expect(await result).toMatchObject({ status: 'passed', duplicateSlugs: null });
  } finally { vi.useRealTimers(); }
});
it('확인된 공통 장애만 중단 대상으로 삼고 원시 오류를 표시하지 않는다', () => {
  expect(sharedNewsFailure({ toolFailure: { kind: 'credit_exhausted' } })).toBe('credit_exhausted');
  expect(sharedNewsFailure({ toolFailure: { kind: 'rate_limited', httpStatus: 429 } })).toBe('rate_limited');
  expect(queueStatusLabel({ reason: 'rate_limited' })).toContain('요청 속도 제한');
  for (const value of [null, {}, { toolFailure: null }, { toolFailure: { kind: 'rate_or_quota' } },
    { toolFailure: { kind: 'rate_limited' } },
    { toolFailure: { kind: 'timeout' } }, { toolFailure: { kind: '비밀 원시 응답' } }])
    expect(sharedNewsFailure(value)).toBeNull();
  expect(queueStatusLabel({ reason: 'credit_exhausted' })).toContain('결제 잔액');
});
it('한국 시간 예약 경계와 다음 날짜를 계산한다', () => {
  expect(nextNewsRun(new Date('2026-10-26T02:09:59Z'))).toContain('11:10');
  expect(nextNewsRun(new Date('2026-10-26T02:10:00Z'))).toContain('5:10');
  const tomorrow = nextNewsRun(new Date('2026-10-26T08:10:00Z'));
  expect(tomorrow).toContain('27');
  expect(tomorrow).toContain('8:10');
  expect(nextNewsRun(new Date('2026-12-30T23:09:59Z'))).toContain('8:10');
  expect(nextNewsRun(new Date('2026-12-30T23:10:00Z'))).toContain('11:10');
  const jobs = JSON.parse(readFileSync('vercel.json', 'utf8')).crons;
  expect(jobs.filter((job: { path: string }) => job.path === '/api/cron/editorial-news-publish'))
    .toEqual([{ path: '/api/cron/editorial-news-publish', schedule: '10 2,8,23 * * *' }]);
});
it('원본과 두 반응형 사진을 모두 확인하며 한 파일 실패도 보류한다', async () => {
  const request = vi.fn().mockResolvedValue(new Response(null, { headers: { 'content-type': 'image/webp' } }));
  vi.stubGlobal('fetch', request);
  expect((await checkNewsPhoto(article)).status).toBe('passed');
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls.every(([url, options]) => url.startsWith('https://www.keepioo.com/images/news/')
    && options.method === 'HEAD' && options.redirect === 'error')).toBe(true);
  request.mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect((await checkNewsPhoto(article)).status).toBe('held');
});
it('성공 상태의 오류 문서와 연결 실패도 사진으로 인정하지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { headers: { 'content-type': 'text/html' } })));
  expect((await checkNewsPhoto(article)).status).toBe('held');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('연결 실패')));
  expect((await checkNewsPhoto(article)).status).toBe('held');
});
it('허용된 주제 사진이 없거나 공식 사진 전용이면 요청하지 않는다', async () => {
  const request = vi.fn(); vi.stubGlobal('fetch', request);
  expect((await checkNewsPhoto({ ...article, title: '새 행정 안내' })).status).toBe('held');
  expect((await checkNewsPhoto({ ...article, photoPolicy: 'official-only' })).status).toBe('held');
  expect(request).not.toHaveBeenCalled();
});
it('대기 이유와 확인 실패를 구분한다', () => {
  expect(queueStatusLabel({ reason: 'daily_limit' })).toContain('3편');
  expect(queueStatusLabel({ reason: 'retry_wait' })).toContain('재시도');
  expect(queueStatusLabel({ reason: 'no_candidates' })).toContain('새 후보');
  expect(queueStatusLabel(null)).toContain('확인하지 못');
  expect(queueStatusLabel({ reason: 'unknown' })).toContain('확인하지 못');
});
it('오래된 글과 일정은 재검토 대상으로만 분류하고 상태를 자동 변경하지 않는다', () => {
  const copy = JSON.stringify(article);
  const reasons = newsFollowupReasons(article, new Date('2026-10-28T00:00:00Z'));
  expect(reasons.join(' ')).toContain('7일');
  expect(reasons.join(' ')).toContain('일정');
  expect(JSON.stringify(article)).toBe(copy);
  expect(compareNewsSource(article, null, { hash: '새값', body: '원문' }).sourceState).toContain('미확인');
  expect(compareNewsSource(article, '옛값', { hash: '새값', body: '원문' }).sourceState).toContain('바뀌');
  expect(compareNewsSource(article, '같음', { hash: '같음', body: '원문' }).sourceState).toContain('같습니다');
});
it('연령을 바로잡을 때 다른 문단의 복사를 예방한다', () => {
  const guide = newsRetryGuidance('게시물 작성 당시 연령 조건(만 19세 미만)을 동의 조건과 구분해 설명하세요.');
  expect(guide).toContain('작성 당시');
  expect(guide).toContain('50자');
  expect(newsRetryGuidance('원문 문장을 길게 그대로 옮겼습니다.')).toContain('문장 구조');
});
it('날짜와 지시문 수정은 사실을 추가하거나 핵심 조건을 삭제하도록 안내하지 않는다', () => {
  expect(newsRetryGuidance('원문에서 확인하지 못한 숫자: 10월')).toContain('덧붙이지');
  expect(newsRetryGuidance('작성·개발 작업 지시가 본문에 섞였습니다.')).toContain('핵심 조건');
  expect(newsRetryGuidance('다른 오류')).toBe('');
});
it('한복문화주간은 전국 참여처의 정확한 근거가 있을 때만 전국으로 보완한다', () => {
  const evidence = '공모로 선정된 기획프로그램도 전국 곳곳에서 만나볼 수 있다';
  expect(classifyEditorialNews('한복문화주간 행사', `${evidence}.`)).toMatchObject({
    regions: ['nationwide'], regionEvidence: evidence,
  });
  expect(classifyEditorialNews('한복문화주간 행사', '전국 대회 수상자가 참석했다.').regions).toEqual(['unclassified']);
  expect(classifyEditorialNews('임산부의 날 서비스 소개', '서울 마포구 행사장에서 열렸다.').regions).toEqual(['unclassified']);
});
