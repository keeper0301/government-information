import { beforeEach, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ classify: vi.fn(), save: vi.fn(), confirm: vi.fn(), audit: vi.fn() }));
vi.mock('@/lib/admin-actions', () => ({ logAdminAction: m.audit }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { body: '원문' }, error: null }) }) }) }) }) }));
vi.mock('@/lib/press-ingest/filter', () => ({ getPressIngestCandidates: async () => ['a','b','c'].map(id => ({ id, title: id })) }));
vi.mock('@/lib/press-ingest/classify', () => ({ classifyPressNews: m.classify }));
vi.mock('@/lib/press-ingest/candidates', () => ({
  getExistingPressCandidate: async () => null, upsertPressCandidate: m.save,
  buildCandidateUpsert: () => ({ status: 'skipped' }), buildFailedCandidateUpsert: (x: unknown) => x,
  newsSourceUrl: () => '', autoConfirmPendingPressCandidates: m.confirm,
}));
import { runAutoIngest } from '@/lib/press-ingest/ingest';
beforeEach(() => {
  vi.clearAllMocks(); m.save.mockResolvedValue(undefined);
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
