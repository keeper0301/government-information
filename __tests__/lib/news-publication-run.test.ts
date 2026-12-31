import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ insert: vi.fn(), refresh: vi.fn(), rpc: vi.fn(), read: vi.fn(), generate: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: mock.refresh }));
vi.mock('@/lib/cron-auth', () => ({ authorizeCronRequest: () => null }));
import { GET } from '@/app/api/cron/editorial-news-publish/route';
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ insert: mock.insert }), rpc: (name: string, args: { p_mode?: string; p_seen?: unknown }) =>
  args.p_mode === 'claim' ? Promise.resolve({ data: args.p_seen }) : mock.rpc(name, args) }) }));
vi.mock('@/lib/news-publication/source', () => ({ readOfficialNews: mock.read }));
vi.mock('@/lib/news-publication/generate', () => ({ generateVerifiedNews: mock.generate }));
import { runNewsPublication } from '@/lib/news-publication/run';
import { NewsDraftError } from '@/lib/news-publication/errors';
const passedAudit = { version: '검사용', status: 'passed',
  events: ['generation', 'draft', 'sourceState', 'facts', 'quality', 'contentDepth']
    .flatMap(stage => ['started', 'passed'].map(status => ({ stage, status, attempt: 1 }))) };
const row = { id: '후보', source_id: '148972915', title: '군 복무 청년 보험 지원',
  source_url: 'https://www.korea.kr/news/customizedNewsView.do?newsId=148972915',
  published_at: '2026-10-06T00:00:00Z', updated_at: null, ministry: '담당 기관', benefit_tags: ['의료'], lease_token: '예약번호' };
beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', '검사용설정');
  vi.resetAllMocks(); vi.setSystemTime(new Date('2026-12-31T11:10:00+09:00')); // 정기 발행 시각으로 고정
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { headers: { 'content-type': 'image/webp' } })));
  mock.read.mockResolvedValue({ title: row.title, url: row.source_url, body: '검증할 원문', hash: '같은본문', publishedAt: '2026-10-06' });
  mock.generate.mockResolvedValue({ reviewAudit: passedAudit, kind: 'change', title: '전역 후 청년 보험 지원 변경', editorialReview: { scope: { passed: true } }, contentDepth: { missingFacts: [], sections: [] }, question: '질문', answer: '설명', audience: '군 복무 청년', sections: [{ heading: '확인', paragraphs: ['해설'], quote: '근거' }] });
  let claimed = false;
  mock.rpc.mockImplementation(async (name) => name === 'screen_editorial_news'
    ? { data: claimed ? null : (claimed = true, row), error: null } : { data: true, error: null });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it.each(['credit_exhausted', 'insufficient_quota', 'authentication', 'permission', 'rate_or_quota'])
('공통 장애 %s는 근거를 저장하고 다음 후보를 예약하지 않는다', async kind => {
  const evidence = { toolFailure: { kind, ...(kind === 'rate_or_quota' ? { httpStatus: 429 } : {}) }, reviewAudit: { events: [{ stage: 'generation', status: 'held' }] } };
  mock.generate.mockRejectedValueOnce(new NewsDraftError('작성 서비스 공통 장애', evidence));
  expect(await runNewsPublication()).toMatchObject({ attempted: 1, held: 1, published: 0, stopReason: kind });
  expect(mock.rpc.mock.calls.filter(([name]) => name === 'screen_editorial_news')).toHaveLength(1);
  expect(mock.rpc.mock.calls[1][1].p_evidence).toEqual({ ...evidence, preflight: {
    sourceHash: '같은본문', photo: expect.objectContaining({ status: 'passed' }) } });
});
it('공통 장애 보류 저장이 충돌해도 다음 후보를 소비하지 않는다', async () => {
  mock.generate.mockRejectedValueOnce(new NewsDraftError('잔액 소진', { toolFailure: { kind: 'credit_exhausted' } }));
  mock.rpc.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: false });
  expect(await runNewsPublication()).toMatchObject({ attempted: 1, held: 0, conflicts: 1, stopReason: 'credit_exhausted' });
  expect(mock.rpc).toHaveBeenCalledTimes(2);
});
it('첫 글 공개 후 공통 장애가 발생하면 이미 공개한 주소와 건수를 유지한다', async () => {
  mock.generate.mockReset().mockResolvedValueOnce({ reviewAudit: passedAudit, title: '한복문화주간 행사', sections: [] })
    .mockRejectedValueOnce(new NewsDraftError('잔액 소진', { toolFailure: { kind: 'credit_exhausted' } }));
  mock.rpc.mockImplementation(async name => ({ data: name === 'screen_editorial_news' ? row : true }));
  mock.insert.mockResolvedValueOnce({ error: null });
  const response = await (await GET(new Request('https://www.keepioo.com'))).json();
  expect(response).toMatchObject({ attempted: 2, published: 1, held: 1, runRecorded: true,
    stopReason: 'credit_exhausted', slugs: [`policy-brief-${row.source_id}`] });
  expect(JSON.stringify(response)).not.toMatch(/attempts|예약번호|검증할 원문/);
  expect(mock.insert.mock.calls[0][0].result.attempts).toMatchObject([
    { sourceId: row.source_id, status: 'published' }, { sourceId: row.source_id, status: 'held', reason: 'credit_exhausted' }]);
});
const finished = () => mock.rpc.mock.calls.find(call => call[0] === 'finish_editorial_news')![1];
it('후보가 없을 때 예약 잠금 안에서 반환된 종료 이유를 보존한다', async () => {
  mock.rpc.mockResolvedValueOnce({ data: { stopReason: 'daily_limit' }, error: null });
  expect(await runNewsPublication()).toMatchObject({ attempted: 0, published: 0, stopReason: 'daily_limit' });
  expect(mock.generate).not.toHaveBeenCalled();
});
it('한 편 공개 후 다음 예약이 실패해도 공개 건수와 주소를 보존한다', async () => {
  mock.rpc.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: true })
    .mockResolvedValueOnce({ error: { message: '비공개 내부 오류' } });
  mock.refresh.mockImplementationOnce(() => { throw Error('홈 갱신 실패'); });
  mock.insert.mockRejectedValueOnce(Error('기록 실패'));
  const response = await GET(new Request('https://www.keepioo.com'));
  expect(await response.json()).toMatchObject({ published: 1, runRecorded: false, refreshFailed: true, stopReason: 'failed', slugs: [`policy-brief-${row.source_id}`] });
  expect(mock.refresh.mock.calls.flat()).toEqual(['/', '/news', '/news/policy-brief-148972915']);
  expect(mock.insert).toHaveBeenCalledTimes(1);
  expect(mock.insert.mock.calls[0][0].result.failedPaths).toEqual(['/']);
});
it('검사 뒤 원문 변경으로 보류돼도 완료된 검수 근거를 보존한다', async () => {
  const reviewAudit = { version: '검사용', status: 'passed', events: [{ attempt: 1, stage: 'contentDepth', status: 'passed' }] };
  mock.generate.mockResolvedValueOnce({ reviewAudit, sections: [], editorialReview: {}, contentDepth: {} });
  mock.read.mockResolvedValueOnce({ title: row.title, hash: '처음', publishedAt: '2026-10-06' })
    .mockResolvedValueOnce({ title: row.title, hash: '바뀜', publishedAt: '2026-10-06' });
  expect(await runNewsPublication()).toMatchObject({ held: 1, published: 0 });
  expect(finished()).toMatchObject({ p_article: null, p_reason: expect.stringContaining('원문이 변경'), p_evidence: { reviewAudit } });
});
it('100초를 사용했으면 다음 후보를 예약하지 않고 현재 결과를 돌려준다', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValue(100000);
  try {
    expect(await runNewsPublication()).toMatchObject({ attempted: 1, published: 1 });
    expect(mock.rpc).toHaveBeenCalledTimes(2);
  } finally { clock.mockRestore(); }
});
it('작성 도구 설정이 없으면 후보 예약 전에 멈춰 하루 한도를 소비하지 않는다', async () => {
  vi.stubEnv('GEMINI_API_KEY', '');
  await expect(runNewsPublication()).rejects.toThrow('설정이 없습니다');
  expect(mock.rpc).not.toHaveBeenCalled();
});
it('원문을 두 번 읽고 같은 경우에만 자동 확인 표시와 함께 공개한다', async () => {
  expect(await runNewsPublication()).toMatchObject({ published: 1, held: 0 });
  expect(mock.read).toHaveBeenCalledTimes(2);
  const saved = finished();
  expect(saved.p_article.title).toBe('전역 후 청년 보험 지원 변경');
  expect(saved.p_evidence).toMatchObject({ editorialReview: { scope: { passed: true } }, contentDepth: { missingFacts: [], sections: [] } });
  expect(saved.p_article).not.toHaveProperty("contentDepth");
  expect(saved.p_article).not.toHaveProperty('reviewAudit');
  expect(saved.p_evidence.listProof).toMatch(/^[a-f0-9]{64}$/);
  expect(saved.p_evidence.reviewAudit.version).toBe('검사용');
  expect(saved.p_evidence.photoReview).toMatchObject({
    status: 'passed', url: expect.stringMatching(/^\/images\/news\/.+\.webp$/),
    sourceUrl: expect.stringMatching(/^https:\/\//), licenseUrl: expect.stringMatching(/^https:\/\//),
  });
  expect(saved.p_article).toMatchObject({ automaticPublication: { sourceHash: '같은본문' }, classification: { regions: ['unclassified'] } });
  expect(saved.p_evidence.sections[0].quote).toBe('근거');
});
it('원문이 바뀌거나 날짜가 다르면 공개하지 않는다', async () => {
  mock.read.mockResolvedValueOnce({ title: row.title, hash: '옛본문', publishedAt: '2026-10-06' });
  expect(await runNewsPublication()).toMatchObject({ published: 0, held: 1 });
  mock.read.mockResolvedValue({ title: row.title, hash: '같은본문', publishedAt: '2026-10-05' });
  mock.rpc.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: null });
  expect(await runNewsPublication()).toMatchObject({ published: 0, held: 1 });
});
it('주소가 있는 원문 근거는 비공개 자료에만 저장하고 공개 글에서 제외한다', async () => {
  const quote = '공식 안내 https://example.go.kr/apply 에서 참여 방법을 확인합니다.';
  mock.generate.mockResolvedValueOnce({ reviewAudit: passedAudit, kind: 'application', title: '한복문화주간 참여 방법 안내', question: '어떻게 참여하나요?',
    answer: '공식 참여 방법을 확인하세요.', audience: '참여를 준비하는 청년',
    sections: [{ heading: '참여 방법 확인', paragraphs: ['기관의 참여 안내를 확인합니다.'], quote }] });
  expect(await runNewsPublication()).toMatchObject({ published: 1, held: 0 });
  const saved = finished();
  expect(saved.p_evidence.sections[0].quote).toBe(quote);
  expect(saved.p_article.sections).toEqual([{ heading: '참여 방법 확인', paragraphs: ['기관의 참여 안내를 확인합니다.'] }]);
  expect(JSON.stringify(saved.p_article)).not.toContain('example.go.kr');
  expect(mock.read.mock.calls.every(([url]) => url === row.source_url)).toBe(true);
});
it('사진 없는 신규 주제는 공개하지 않고 기존 검수와 사진 보류 근거를 남긴다', async () => {
  const original = await mock.generate();
  mock.generate.mockResolvedValue({ ...original, title: '새 행정 체계 개편 안내' });
  expect(await runNewsPublication()).toMatchObject({ published: 0, held: 1 });
  expect(finished()).toMatchObject({ p_article: null, p_reason: expect.stringContaining('자료사진'),
    p_evidence: { editorialReview: { scope: { passed: true } }, photoReview: { status: 'held' } } });
});
it('한 후보가 실패해도 다음 후보를 처리하며 저장 충돌을 발행으로 세지 않는다', async () => {
  const events = [{ attempt: 1, stage: 'draft', status: 'held', reason: '연도는 원문 기준' },
    { attempt: 2, stage: 'draft', status: 'held', reason: '원문 문장을 길게 그대로 옮겼습니다.' }];
  mock.generate.mockRejectedValueOnce(new NewsDraftError('근거 불충분', { reviewAudit: { events } }));
  let count = 0;
  mock.rpc.mockImplementation(async (name) => name === 'screen_editorial_news'
    ? { data: count++ < 2 ? row : null } : { data: count === 1 });
  const result = await runNewsPublication();
  expect(result).toMatchObject({ attempted: 2, held: 1, published: 0, conflicts: 1,
    attempts: [{ status: 'held', stage: 'generation', review: [{ attempt: 1, reason: 'year' }, { attempt: 2, reason: 'source_copy' }] },
      { status: 'conflict', stage: 'publish' }] });
  expect(JSON.stringify(result)).not.toMatch(/근거 불충분|검증할 원문|예약번호|연도는 원문 기준/);
});
it('예약할 자료가 없으면 작성 도구를 부르지 않는다', async () => {
  mock.rpc.mockResolvedValue({ data: null });
  expect(await runNewsPublication()).toMatchObject({ attempted: 0, published: 0 });
  expect(mock.generate).not.toHaveBeenCalled();
});
it('수집 태그와 전국 순위 표현을 공개 분류에 복사하지 않는다', async () => {
  mock.generate.mockResolvedValueOnce({ reviewAudit: passedAudit, title: '부산 동래온천, 전국 네 번째 온천도시', sections: [] });
  await runNewsPublication();
  expect(finished().p_article.classification).toEqual({ benefits: ['문화'], regions: ['busan'] });
});
it('검사에 걸린 실제 초안과 이유는 비공개 저장소에만 남긴다', async () => {
  mock.generate.mockRejectedValueOnce(new NewsDraftError('설명 분량이 기준 밖입니다: 400자.', { draft: { answer: '공개하면 안 되는 초안' } }));
  expect(await runNewsPublication()).toMatchObject({ published: 0, held: 1, slugs: [] });
  expect(finished()).toMatchObject({ p_article: null, p_reason: expect.stringContaining('400자'),
    p_evidence: { draft: { answer: '공개하면 안 되는 초안' } } });
});
it('오전 전부 보류 후에도 오후 여섯 후보를 검토할 수 있다', async () => {
  mock.rpc.mockImplementation(async name => ({ data: name === 'screen_editorial_news' ? row : true }));
  mock.read.mockRejectedValue(new Error('원문 읽기 실패'));
  for (let i = 0; i < 2; i++)
    expect(await runNewsPublication()).toMatchObject({ attempted: 6, held: 6, published: 0, stopReason: 'candidate_limit' });
  expect(mock.rpc.mock.calls.filter(([name]) => name === 'screen_editorial_news')).toHaveLength(12);
  expect(mock.generate).not.toHaveBeenCalled();
});
it('공식 제목에 맞는 사진이 없으면 작성 전에 보류한다', async () => {
  mock.rpc.mockResolvedValueOnce({ data: { ...row, title: '행정 문서 정리' } });
  mock.read.mockResolvedValue({ title: '행정 문서 정리', publishedAt: '2026-10-06', body: '공식 설명' });
  mock.rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: null });
  expect(await runNewsPublication()).toMatchObject({ held: 1, published: 0 });
  expect(mock.generate).not.toHaveBeenCalled();
  expect(mock.rpc.mock.calls[1][1].p_evidence.preflight.photo.status).toBe('held');
});
it('작은 사진 하나가 실패하면 작성 비용 없이 보류한다', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect(await runNewsPublication()).toMatchObject({ held: 1, published: 0 });
  expect(mock.generate).not.toHaveBeenCalled();
});
it('사전 확인이 성공해도 최종 사진 오류는 보류하고 본문 근거를 남긴다', async () => {
  let calls = 0;
  vi.mocked(fetch).mockImplementation(async () => new Response(null, {
    status: ++calls === 5 ? 404 : 200, headers: { 'content-type': 'image/webp' },
  }));
  expect(await runNewsPublication()).toMatchObject({ held: 1, published: 0 });
  expect(mock.rpc.mock.calls[1][1].p_evidence).toMatchObject({
    preflight: { photo: { status: 'passed' } }, photoReview: { status: 'held' }, reviewAudit: passedAudit,
  });
});
it('검수 통과 기록이 비어 있으면 목록에서 누락되기 전에 보류한다', async () => {
  mock.generate.mockResolvedValueOnce({ title: '한복문화주간 행사', sections: [], reviewAudit: { status: 'passed', events: [] } });
  expect(await runNewsPublication()).toMatchObject({ published: 0, held: 1 });
  expect(mock.rpc.mock.calls[1][1].p_reason).toContain('검수 기록');
});
