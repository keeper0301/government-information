import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), generate: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mock.rpc }) }));
vi.mock('@/lib/news-publication/generate', () => ({ generateVerifiedNews: mock.generate }));
import { runNewsPublication } from '@/lib/news-publication/run';

const row = { id: '기사', source_id: '148978745', title: '대학 등록금 인상 한도',
  source_url: 'https://www.korea.kr/news/customizedNewsView.do?newsId=148978745&keyType=KW01',
  published_at: '2026-12-24T00:00:00Z', updated_at: null };
function page(length: number) {
  return new Response(`<h1>${row.title}</h1><div class="info">2026.12.24</div><div class="article_body">
    <p>${'가'.repeat(length)}</p><figure><figcaption>${'설명'.repeat(100)}</figcaption></figure></div>`);
}
beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', '시험용');
  mock.rpc.mockReset();
  mock.generate.mockReset();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('분량 미달은 조회만 하고 다음 정상 후보가 남은 검수 자리를 쓴다', async () => {
  vi.stubGlobal('fetch', vi.fn());
  const next = { ...row, id: '다음', source_id: '148978646', title: '중소기업 청년 소득세 감면',
    source_url: row.source_url.replace('148978745', '148978646') };
  vi.mocked(fetch).mockResolvedValueOnce(page(636))
    .mockResolvedValueOnce(new Response((await page(700).text()).replace(row.title, next.title)))
    .mockResolvedValue(new Response(null, { headers: { 'content-type': 'image/webp' } }));
  mock.rpc.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: { skipped: true } })
    .mockResolvedValueOnce({ data: next }).mockResolvedValueOnce({ data: { ...next, lease_token: '예약' } })
    .mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: { stopReason: 'no_candidates' } });
  mock.generate.mockRejectedValueOnce(new Error('검수 보류'));
  expect(await runNewsPublication()).toMatchObject({ attempted: 1, held: 1, shortSources: [row.source_id] });
  expect(mock.rpc.mock.calls.map(([name, args]) => args?.p_mode ?? name)).toEqual([
    'preview','short','preview','claim','finish_editorial_news','preview',
  ]);
  expect(mock.generate).toHaveBeenCalledTimes(1);
});
it('확인 도중 순번이 달라지면 이전 원문으로 작성하지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(page(700)));
  mock.rpc.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: { changed: true } })
    .mockResolvedValueOnce({ data: { stopReason: 'no_candidates' } });
  expect(await runNewsPublication()).toMatchObject({ attempted: 0, held: 0, published: 0 });
  expect(mock.generate).not.toHaveBeenCalled();
});
it('짧은 기사 제외 기록이 저장되지 않으면 무한 반복하지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(page(636)));
  mock.rpc.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ error: { message: '저장 실패' } });
  expect(await runNewsPublication()).toMatchObject({ attempted: 0, shortSources: [], stopReason: 'failed' });
  expect(mock.rpc).toHaveBeenCalledTimes(2);
});
it('한국 시간 오전 발표는 전날로 오인하지 않고 마지막 회차 전까지 분량 미달로 제외한다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(page(636)));
  mock.rpc.mockResolvedValueOnce({ data: { ...row, published_at: '2026-12-23T23:00:00Z' } })
    .mockResolvedValueOnce({ data: { skipped: true } }).mockResolvedValueOnce({ data: { stopReason: 'no_candidates' } });
  expect(await runNewsPublication()).toMatchObject({ attempted: 0, shortSources: [row.source_id] });
});
it('짧은 글이 연달아 나와도 조회 상한에서 멈추고 시간 초과로 잘못 기록하지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => page(636)));
  mock.rpc.mockImplementation(async (_, args) => ({ data: args.p_mode === 'preview' ? row : { skipped: true } }));
  expect(await runNewsPublication()).toMatchObject({ attempted: 0, stopReason: 'candidate_limit' });
  expect(fetch).toHaveBeenCalledTimes(18);
});
