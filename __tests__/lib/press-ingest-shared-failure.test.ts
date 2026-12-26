import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ list: vi.fn(), existing: vi.fn(), read: vi.fn(), classify: vi.fn(), save: vi.fn(), confirm: vi.fn(), audit: vi.fn() }));
vi.mock('@/lib/admin-actions', () => ({ logAdminAction: m.audit }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ insert: m.save, select: () => ({ eq() { return this; }, maybeSingle: m.read }) }) }) }));
vi.mock('@/lib/press-ingest/filter', () => ({ getPressIngestCandidates: m.list }));
vi.mock('@/lib/press-ingest/classify', () => ({ classifyPressNews: m.classify }));
vi.mock('@/lib/press-ingest/candidates', () => ({
  getExistingPressCandidate: m.existing,
  buildCandidateUpsert: () => ({ status: 'skipped' }), buildFailedCandidateUpsert: (x: unknown) => ({ status: "failed", payload: x }),
  newsSourceUrl: () => '', autoConfirmPendingPressCandidates: m.confirm,
}));
import { runAutoIngest } from '@/lib/press-ingest/ingest';
beforeEach(() => {
  vi.clearAllMocks(); m.save.mockResolvedValue({ error: null });
  m.list.mockResolvedValue(['a','b','c'].map(id => ({ id, title: id })));
  m.existing.mockResolvedValue(null);
  m.read.mockResolvedValue({ data: { body: '원문' }, error: null });
  m.confirm.mockResolvedValue({ confirmed: 0, fallback_filled: 0, layer_breakdown: {}, skipped_no_url: 0, errors: [] });
});
it.each([
  ['OpenAI API 오류 429: {"error":{"code":"credit_balance_exhausted"}}', 'credit_exhausted'],
  ['OpenAI API 오류 401: {}', 'authentication'],
])('stops a shared failure without marking candidates permanently failed: %s', async (message, reason) => {
  m.classify.mockRejectedValue(new Error(message));
  const result = await runAutoIngest();
  expect(result).toMatchObject({ stop_reason: reason, queued_failed: 0, classified: 0 });
  expect(m.classify).toHaveBeenCalledTimes(1);
  expect(m.save).not.toHaveBeenCalled();
  expect(result.errors.join(' ')).not.toContain('OpenAI API 오류');
});
it('keeps per-item parse errors on the existing failed-candidate path', async () => {
  m.classify.mockRejectedValue(new Error('JSON 파싱 실패: invalid'));
  expect(await runAutoIngest()).toMatchObject({ queued_failed: 3, classified: 0 });
});

vi.mock('@/lib/cron-auth', () => ({ authorizeCronRequest: () => null }));
vi.mock('@/lib/ops/audit-cron-run', () => ({ auditCronRun: m.audit }));
import { GET } from '@/app/api/cron/press-ingest/route';
import { afterEach } from 'vitest';
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('제미나이만 설정해도 후보 분석을 실행하고 한도 오류에서 멈춘다', async () => {
  vi.stubEnv('OPENAI_API_KEY', '');
  vi.stubEnv('GEMINI_API_KEY', '검사용');
  m.classify.mockRejectedValue(new Error('재미나이 API 오류 429:'));
  await GET(new Request('https://example.org'));
  expect(m.classify).toHaveBeenCalledTimes(1);
  expect(m.save).not.toHaveBeenCalled();
});

it('제미나이 키가 공백이면 기존 키가 있어도 실행하지 않는다', async () => {
  vi.stubEnv('OPENAI_API_KEY', '이전키');
  vi.stubEnv('GEMINI_API_KEY', ' ');
  await GET(new Request('https://example.org'));
  expect(m.classify).not.toHaveBeenCalled();
  expect(m.audit).toHaveBeenCalledWith('press_ingest_run', expect.objectContaining({ skipped: expect.any(String) }));
});

it('실제 분류 함수가 제미나이 응답의 신뢰도와 원문 주소를 검수한다', async () => {
  const actual = await vi.importActual<typeof import('@/lib/press-ingest/classify')>('@/lib/press-ingest/classify');
  vi.stubEnv('OPENAI_API_KEY', '');
  vi.stubEnv('GEMINI_API_KEY', '검사용');
  const text = JSON.stringify({ is_policy: true, program_type: 'welfare', apply_url: 'https://example.org/fake' });
  const request = vi.fn().mockResolvedValue(Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }],
  }));
  vi.stubGlobal('fetch', request);
  const result = await actual.classifyPressNews({ title: '제목', summary: null, body: '본문' });
  expect(request.mock.calls[0][0]).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\//);
  expect(result).toMatchObject({ confidence: 'low', apply_url: null });
});

it('본문 조회 실패와 사라진 본문은 영구 제외로 저장하지 않는다', async () => {
  m.read.mockResolvedValueOnce({ error: { message: '연결 중단' } })
    .mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: { body: '  ' } });
  m.classify.mockResolvedValue({ is_policy: false });
  const result = await runAutoIngest();
  expect(result.errors).toHaveLength(3);
  expect(m.classify).not.toHaveBeenCalled();
  expect(m.save).not.toHaveBeenCalled();
});

it('동시에 먼저 저장된 후보는 덮어쓰거나 다시 집계하지 않는다', async () => {
  m.classify.mockResolvedValue({ is_policy: false });
  m.save.mockResolvedValueOnce({ error: { code: '23505' } });
  expect(await runAutoIngest()).toMatchObject({ skipped_existing: 1, queued_skipped: 2, queued_failed: 0 });
  expect(m.save).toHaveBeenCalledTimes(3);
});

it('저장 오류를 분류 실패로 바꿔 두 번 쓰지 않는다', async () => {
  m.classify.mockResolvedValue({ is_policy: false });
  m.save.mockResolvedValueOnce({ error: { code: '500' } });
  const result = await runAutoIngest();
  expect(result.queued_skipped).toBe(2);
  expect(result.errors).toHaveLength(1);
  expect(m.save).toHaveBeenCalledTimes(3);
});

it('먼저 처리된 10건을 지나 미처리 50건까지만 요청한다', async () => {
  m.list.mockResolvedValue(Array.from({ length: 70 }, (_, i) => ({ id: String(i), title: String(i) })));
  m.existing.mockImplementation(async (id: string) => Number(id) < 10 ? { id } : null);
  m.classify.mockResolvedValue({ is_policy: false });
  const result = await runAutoIngest();
  expect(result).toMatchObject({ skipped_existing: 10, candidates: 50, classified: 50, queued_skipped: 50 });
  expect(m.classify).toHaveBeenCalledTimes(50);
  expect(m.classify.mock.calls[0][0].title).toBe('10');
  expect(m.classify.mock.calls[49][0].title).toBe('59');
  expect(m.save).toHaveBeenCalledTimes(50);
});
