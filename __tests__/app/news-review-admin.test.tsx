import { beforeEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
const mock = vi.hoisted(() => ({ auth: vi.fn(), from: vi.fn(), limit: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/admin-auth-server', () => ({ requireAdminUser: mock.auth }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: mock.from, rpc: mock.rpc }) }));
vi.mock('next/navigation', () => ({ redirect: () => { throw Error('로그인 필요'); } }));
import Page from '@/app/admin/news/review/page';
import { reviewLines } from '@/lib/news-publication/review-display';
import { publicNewsArticles } from '@/lib/news-publication/search';
import { EDITORIAL_NEWS } from '@/lib/editorial-news-data';
vi.mock('@/lib/news-publication/search', () => ({ publicNewsArticles: vi.fn(async () => []) }));
beforeEach(() => {
  vi.clearAllMocks();
  mock.auth.mockResolvedValue({ id: '관리자' });
  mock.rpc.mockResolvedValue({ data: { reason: 'daily_limit' } });
  const ordered = { order: () => ({ limit: mock.limit }) };
  mock.from.mockReturnValue({ select: () => ({ ...ordered, eq: () => ordered }) });
});
it('한도 도달 상태에서도 최근 공통 장애와 필요한 조치를 함께 표시한다', async () => {
  mock.rpc.mockResolvedValue({ data: { reason: 'attempt_limit' } });
  mock.limit.mockResolvedValueOnce({ data: [{ published_at: '2026-10-20T02:11:00Z' }] })
    .mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [{
      source_id: '148973397', status: 'held', reason: '작성 도구의 결제 잔액이 소진됐습니다.',
      attempted_at: '2026-10-26T02:10:00Z', tool_failure: { kind: 'credit_exhausted' },
    }] });
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain('후보 검사 한도');
  expect(html).toContain('최근 기사 시도에서 확인한 공통 장애');
  expect(html).toContain('결제 잔액과 사용 한도');
  expect(html).toContain('과거 시도 기록');
  expect(html).toContain('마지막 자동 공개');
  expect(html).toContain('다음 예약 시각');
});
it('최신 시도가 성공하면 오래된 공통 장애를 현재 안내로 남기지 않는다', async () => {
  mock.limit.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [{ status: 'published', source_id: '148973398' },
      { status: 'held', source_id: '148973397', tool_failure: { kind: 'credit_exhausted' } }] });
  expect(renderToStaticMarkup(await Page())).not.toContain('최근 기사 시도에서 확인한 공통 장애');
});
it('관리자가 아니면 비공개 자료 조회 전에 차단한다', async () => {
  mock.auth.mockResolvedValue(null);
  await expect(Page()).rejects.toThrow('로그인 필요');
  expect(mock.from).not.toHaveBeenCalled();
  expect(publicNewsArticles).not.toHaveBeenCalled();
});
it('최근 처리 기록 밖에 있는 공개 기사도 현재 사진을 비교해 두 기사로 연결한다', async () => {
  mock.limit.mockResolvedValue({ data: [] });
  vi.mocked(publicNewsArticles).mockResolvedValueOnce([
    { ...EDITORIAL_NEWS[0], slug: 'policy-brief-148990001', title: '공공주택 공급 소식' },
    { ...EDITORIAL_NEWS[0], slug: 'policy-brief-148990002', title: '공공임대 모집' },
    { ...EDITORIAL_NEWS[0], slug: 'policy-brief-148990003', title: '한복 체험' },
  ]);
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain('중복 사진 교체 권장');
  expect(html.match(/같은 사진 그룹/g)).toHaveLength(1);
  for (const id of ['148990001', '148990002']) expect(html).toContain('href="/news/policy-brief-' + id + '"');
  expect(html).not.toContain('/news/policy-brief-148990003');
  expect(html).toContain('공공임대 모집');
  expect(html).toContain('발행을 막지 않습니다');
});
it('보류 사유와 작성 전 중복 안내를 구분하고 비공개 기사로 연결하지 않는다', async () => {
  mock.limit.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [{ status: 'held', source_id: '148990005', reason: '본문 부족',
      preflight_duplicates: ['policy-brief-148990003', '비공개주소'] }] });
  vi.mocked(publicNewsArticles).mockResolvedValueOnce([
    { ...EDITORIAL_NEWS[0], slug: 'policy-brief-148990003', title: '한복 체험' },
  ]);
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain('작성 전 검사 당시 같은 사진을 쓴 기사');
  expect(html).toContain('/news/policy-brief-148990003');
  expect(html).not.toContain('비공개주소');
  expect(html).toContain('보류 이유: 본문 부족');
});
it('사진 비교 실패를 중복 없음으로 표시하지 않고 검수 화면을 유지한다', async () => {
  mock.limit.mockResolvedValue({ data: [] });
  vi.mocked(publicNewsArticles).mockRejectedValueOnce(new Error('비공개 오류'));
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain('사진 중복 여부를 확인하지 못했습니다');
  expect(html).not.toContain('비공개 오류');
  expect(html).toContain('최근 예약 실행');
});
it('이전 기록은 검사 통과로 표시하지 않고 보류 이유를 표시한다', async () => {
  mock.limit.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [{ source_id: '148973397', status: 'held', reason: '원문에 없는 날짜', review_audit: null }] });
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain('검수 단계 기록 없음');
  expect(html).toContain('원문에 없는 날짜');
  expect(mock.limit).toHaveBeenCalledWith(100);
});
it('조회 오류를 빈 결과로 숨기지 않는다', async () => {
  mock.limit.mockResolvedValue({ error: { message: '비공개 내부 오류' } });
  const html = renderToStaticMarkup(await Page());
  expect(html).toContain('불러오지 못했습니다');
  expect(html).not.toContain('비공개 내부 오류');
});
it('최근 확인한 미분류 기사도 지역 재확인 대상으로 표시한다', async () => {
  mock.limit.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [{ source_id: '148973720', status: 'published', article_title: '임산부 서비스 소개',
      article_answer: '서비스 안내', checked_at: '2099-01-01', classification: { regions: ['unclassified'], benefits: ['양육'] } }] });
  expect(renderToStaticMarkup(await Page())).toContain('적용 지역의 근거를 다시 확인할 대상');
});
it('처리 자료가 없으면 빈 현황을 안내한다', async () => {
  mock.limit.mockResolvedValue({ data: [], error: null });
  expect(renderToStaticMarkup(await Page())).toContain('처리 기록이 없습니다.');
});
it('시도별 마지막 단계 상태를 보여주며 잘못된 기록을 무시한다', () => {
  const lines = reviewLines({ version: '검사용', events: [null, { attempt: 1, stage: '__proto__', status: 'passed' },
    { attempt: 1, stage: 'facts', status: 'started' }, { attempt: 1, stage: 'facts', status: 'held' },
    { attempt: 2, stage: 'facts', status: 'started' }] });
  expect(lines).toContain('1차 · 사실 대조: 보류');
  expect(lines).toContain('2차 · 사실 대조: 시작·완료 미확인');
  expect(lines.join()).not.toContain('본문 충실도 검사: 통과');
});
it('재시도 중이거나 이전 시도의 검수 기록이면 현재 통과로 표시하지 않는다', () => {
  const old = { checkedAt: '2026-10-18T01:00:00Z', events: [{ attempt: 1, stage: 'facts', status: 'passed' }] };
  for (const status of ['processing', 'held']) {
    const lines = reviewLines(old, '2026-10-19T01:00:00Z', status).join(' ');
    expect(lines).toContain('이번 시도의 검수 결과는 아직');
    expect(lines).not.toContain('사실 대조: 통과');
  }
});

async function renderRun(result: unknown) {
  mock.limit.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [
    { id: 1, finished_at: '2026-12-30T23:11:00Z', result },
  ] }).mockResolvedValueOnce({ data: [] });
  return renderToStaticMarkup(await Page());
}

it('만료 임박 재검수에서 같은 원문 재시도까지 저장 순서대로 보여준다', async () => {
  const html = await renderRun({
    mode: 'expiry', attempted: 3, published: 1, held: 1, conflicts: 1, stopReason: 'no_candidates',
    attempts: [
      { sourceId: '148978760', status: 'held' },
      { sourceId: '148978735', status: 'conflict' },
      { sourceId: '148978760', status: 'published' },
    ], shortSources: ['148978745'],
  });
  expect(html).toContain('만료 임박 재검수');
  expect(html).toContain('시도 3건 · 공개 1건 · 보류 1건 · 처리 충돌 1건');
  expect(html.match(/\d{9} · (?:보류|처리 충돌|공개)/g)).toEqual([
    '148978760 · 보류', '148978735 · 처리 충돌', '148978760 · 공개',
  ]);
  expect(html).toContain('700자 미만 제외 1건');
  expect(html).toContain('148978745');
  expect(html).not.toContain('현재 조건에 맞는 새 후보가 없습니다.');
});

it('정기 발행에서 분량 미달로만 제외된 원문을 검수 시도와 구분한다', async () => {
  const html = await renderRun({ mode: 'regular', attempted: 0, published: 0, held: 0, conflicts: 0,
    attempts: [], shortSources: ['148978745'], stopReason: 'no_candidates' });
  expect(html).toContain('정기 발행');
  expect(html).toContain('시도 0건 · 공개 0건 · 보류 0건');
  expect(html).toContain('700자 미만 제외 1건');
  expect(html).toContain('148978745');
});

it('실제로 시도가 없으면 순서 누락 경고를 생략하고 일부 시도가 빠지면 경고한다', async () => {
  expect(await renderRun({ attempted: 0 })).not.toContain('시도 순서 미확인');
  const html = await renderRun({ attempted: 2, attempts: [{ sourceId: '148978735', status: 'held' }] });
  expect(html).toContain('시도 순서 미확인');
  expect(html).toContain('148978735 · 보류');
});

it('이전 회차의 없는 항목을 0건이나 실행 시각으로 추측하지 않는다', async () => {
  const html = await renderRun({ published: 1 });
  expect(html).toContain('회차 구분 미확인');
  expect(html).toContain('시도 미확인 · 공개 1건 · 보류 미확인');
  expect(html).toContain('700자 미만 제외 미확인');
  expect(html).toContain('시도 순서 미확인');
});

it('잘못된 내부 기록을 그대로 표시하거나 누락을 정상 처리로 세지 않는다', async () => {
  const html = await renderRun({ mode: '비공개값', attempted: 4, held: -1, conflicts: '비공개값',
    shortSources: ['비공개값'], attempts: [null, { sourceId: '비공개값', status: 'published' },
      { sourceId: '148978760', status: '__proto__' }, { sourceId: '148978735', status: 'interrupted' }] });
  expect(html).not.toContain('비공개값');
  expect(html).not.toContain('__proto__');
  expect(html).toContain('보류 미확인 · 처리 충돌 미확인');
  expect(html).toContain('700자 미만 제외 미확인');
  expect(html).toContain('148978760 · 상태 미확인');
  expect(html).toContain('148978735 · 처리 중단');
});
