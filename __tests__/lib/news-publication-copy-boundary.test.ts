import { afterEach, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/lib/llm/text', () => ({ callLLM: mock.call, parseJSONResponse: JSON.parse }));
import { applyCopyRepair, makeCopyRepair } from '@/lib/news-publication/copy-repair';
import { generateVerifiedNews } from '@/lib/news-publication/generate';
afterEach(() => mock.call.mockReset());

// 본문 밖 복사는 한 번 재작성하며, 남은 복사를 별도 사실 판정 전에 보류합니다.
const copied = '정부 발표는 청년 근로자에게 상담과 신청 절차를 구분해서 안내하고 개별 지원 확정 여부는 담당 기관이 따로 판단한다고 설명했습니다.';
const quote = '청년 근로자가 상담을 신청할 수 있습니다.';
const draft = { kind: 'application', title: '청년 근로자의 상담과 지원 확정 구분',
  question: '상담 대상이면 지원도 확정되나요?', answer: '상담을 신청하는 것과 실제 지원이 결정되는 과정은 구분해야 합니다.', audience: '청년 근로자',
  sections: [
    { heading: '상담 대상과 지원 결과', paragraphs: ['청년 근로자에게 상담을 안내한다는 설명만으로 개인의 혜택이 확정되지는 않습니다. 상담 접수와 지원 결정은 서로 다른 과정이므로 자신의 상황에 적용되는 안내를 각각 확인해야 합니다.'], quoteIndex: 0, caseIndex: -1 },
    { heading: '신청 전에 물어볼 내용', paragraphs: ['키피오의 제안: 담당 창구에 현재 상담을 받을 수 있는지 문의하세요. 필요한 절차를 확인하는 것은 안내를 활용하는 방법이며 정부가 추가 자격을 정했다는 뜻은 아닙니다.'], quoteIndex: 0, caseIndex: -1 },
    { heading: '추측하지 않은 항목', paragraphs: ['이 자료에 없는 지원 금액과 준비 서류는 임의로 만들지 않습니다. 상담 안내와 실제 혜택을 구별해서 읽고, 개별 결정에 필요한 세부 조건은 담당 기관의 최신 안내에서 확인해야 합니다.'], quoteIndex: 0, caseIndex: -1 },
  ] };

it.each(['제목', '핵심 답변', '제목과 답변'])('본문 밖 복사가 재작성 후에도 남으면 보류한다: %s', async kind => {
  // 같은 문장을 두 번 쓰면 복사 검사보다 먼저 중복 검사에 걸리므로 서로 다른 원문 구절을 씁니다.
  const copiedAnswer = kind === '제목과 답변' ? copied.replace('정부 발표', '공식 안내') : copied;
  const invalid = { ...draft, ...(kind !== '핵심 답변' ? { title: copied } : {}),
    ...(kind !== '제목' ? { answer: copiedAnswer } : {}) };
  expect(copied.length).toBeGreaterThanOrEqual(50);
  expect(copied.length).toBeLessThanOrEqual(80);
  mock.call.mockResolvedValue(JSON.stringify(invalid));
  await expect(generateVerifiedNews({ title: '청년 상담 공식 안내',
    url: 'https://www.korea.kr/news/policyNewsView.do?newsId=148972915',
    body: `${quote} ${copied} ${copiedAnswer}`, hash: '합성 원문', publishedAt: '2026-10-06' }))
    .rejects.toThrow('원문 문장을 길게 그대로 옮겼습니다.');
  expect(mock.call).toHaveBeenCalledTimes(2);
  expect(mock.call.mock.calls[0][0].responseSchema.name).toBe('policy_news_draft');
});

// 문단을 연결하는 공백도 최종 검사와 똑같이 한 글자로 셉니다.
it.each([49, 50])('문단 경계에서 %i자 일치 여부를 구별한다', length => {
  const left = '가'.repeat(24);
  const right = '나'.repeat(length - 25);
  const input = { sections: [{ paragraphs: [left, right] }] };
  const plan = makeCopyRepair(input, left + ' ' + right);
  if (length === 49) expect(plan).toBeNull();
  else expect(plan?.targets.map(t => t.paragraphIndex)).toEqual([1]);
});

it('독립 복사와 경계 복사를 함께 찾고 어미만 겹친 정상 문단을 보존한다', () => {
  const normal = '신청 후에는 개인별 검토를 거칩니다.';
  const right = '나'.repeat(47);
  const section = { ...draft.sections[1], paragraphs: [normal, right + ' 이후의 설명입니다.'] };
  const input = { ...draft, sections: [{ ...draft.sections[0], paragraphs: [copied] }, section] };
  const plan = makeCopyRepair(input, copied + ' 별개의 구절입니다. ' + right)!;
  expect(plan.targets.map(t => [t.sectionIndex, t.paragraphIndex])).toEqual([[0, 0], [1, 1]]);
  const edits = { paragraph_0: '첫 해설을 다시 씁니다.', paragraph_1: '둘째 해설을 다시 씁니다.' };
  expect(applyCopyRepair(input, { edits }, plan)).toEqual({ ...input, sections: [
    { ...input.sections[0], paragraphs: [edits.paragraph_0] },
    { ...section, paragraphs: [normal, edits.paragraph_1] },
  ] });
  expect(section.paragraphs[0]).toBe(normal);
});

it('앞 문단 어미부터 이어지는 복사 구절과 그 안에 포함된 구절을 중복 요청하지 않는다', () => {
  const text = '나'.repeat(51);
  const input = { sections: [{ paragraphs: ['정상적인 문장입니다.', text] }] };
  const plan = makeCopyRepair(input, '다. ' + text);
  expect(plan?.targets.map(t => t.copied)).toEqual([['다. ' + text]]);
});

it('세 문단에 걸친 50자도 확인하되 중간 소제목을 생략해 연결하지 않는다', () => {
  const parts = ['가'.repeat(14), '나'.repeat(20), '다'.repeat(14)];
  const source = parts.join(' ');
  expect(makeCopyRepair({ sections: [{ paragraphs: parts }] }, source)?.targets.map(t => t.paragraphIndex)).toEqual([1]);
  const sections = parts.map(text => ({ heading: '서로 다른 안내', paragraphs: [text] }));
  expect(makeCopyRepair({ sections }, source)).toBeNull();
});

it('경계 복사가 재작성 뒤에도 남으면 추가 요청 없이 보류한다', async () => {
  const right = copied.slice(0, 47) + ' 이어지는 안내입니다.';
  const section = { ...draft.sections[0], paragraphs: [...draft.sections[0].paragraphs, right] };
  mock.call.mockResolvedValueOnce(JSON.stringify({ ...draft, sections: [section, ...draft.sections.slice(1)] }))
    .mockResolvedValueOnce(JSON.stringify({ edits: { paragraph_0: right } }));
  await expect(generateVerifiedNews({ title: '청년 상담 공식 안내',
    url: 'https://www.korea.kr/news/policyNewsView.do?newsId=148972915',
    body: quote + ' 다른 설명입니다. ' + copied.slice(0, 47), hash: '합성 원문', publishedAt: '2026-10-06' }))
    .rejects.toThrow('원문 문장을 길게 그대로 옮겼습니다.');
  expect(mock.call.mock.calls[1][0].responseSchema.name).toBe('policy_news_copy_repair');
  expect(mock.call).toHaveBeenCalledTimes(2);
});
