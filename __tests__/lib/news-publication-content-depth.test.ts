import { afterEach, expect, it, vi } from 'vitest';
import { contentDepthIssue, contentDepthSchema } from '@/lib/news-publication/content-depth';
import { contentDepthFixture } from './news-content-depth-fixture';
import type { NewsDraft } from '@/lib/news-publication/validation';
const mock = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/lib/llm/text', () => ({ callLLM: mock.call, parseJSONResponse: JSON.parse }));
import { generateVerifiedNews } from '@/lib/news-publication/generate';
afterEach(() => mock.call.mockReset());

const quotes = ['전시는 훈몽자회와 언삼국지 학습 자료를 소개합니다.', '체험관에는 디지털 음절표를 마련했습니다.', '관람 시간은 시설별 안내를 확인해야 합니다.'];
const draft: NewsDraft = { kind: 'report', title: '한글 전시에서 살펴볼 학습 자료와 음절 체험',
  question: '한글 전시에서는 어떤 내용을 살펴볼 수 있나요?',
  answer: '옛 학습 자료와 디지털 음절 체험이 전시의 서로 다른 내용을 보여줍니다. 관람 시간은 시설 안내로 확인해야 합니다.', audience: '한글 전시를 살펴보려는 관람객',
  sections: [
    { heading: '학습 자료의 구성', paragraphs: ['훈몽자회와 언삼국지가 전시 자료로 소개됩니다. 책에 담긴 학습 자료를 보는 부분과 디지털 체험 부분은 구분해서 살펴볼 수 있습니다.'], quote: quotes[0] },
    { heading: '체험관에서 볼 내용', paragraphs: ['디지털 방식으로 음절표를 살펴보는 체험 공간이 마련됐습니다. 책을 보는 전시와는 제시 방식이 다른 내용입니다.'], quote: quotes[1] },
    { heading: '방문 전 이용 시간', paragraphs: ['시설 안내를 통해 관람 시간을 확인해야 합니다. 이 기사만으로 모든 시설의 이용 시간이 같다고 볼 수는 없습니다.'], quote: quotes[2] },
  ] };
const depth = () => ({ ...contentDepthFixture(3), sections: Object.fromEntries(Object.values(contentDepthFixture(3).sections).map((check, i) => [String(i),
  { ...check, role: i === 2 ? 'context' : 'specific', reason: ['훈몽자회와 언삼국지의 학습 자료 전시를 설명합니다.', '디지털 음절표 체험과 책 전시의 차이를 설명합니다.', '시설마다 관람 시간을 확인해야 하는 주의사항입니다.'][i] }])) });

it('구체적인 문화 내용 두 부분과 필요한 주의 한 부분은 허용한다', () => {
  expect(contentDepthIssue(depth(), draft)).toBeNull();
});
it.each([undefined, {}, { missingFacts: [], sections: null }])('검사 누락은 합격으로 처리하지 않는다', value => {
  expect(contentDepthIssue(value, draft)).toContain('누락');
});
it('원문 핵심 누락이 있으면 나머지가 합격이어도 보류한다', () => {
  expect(contentDepthIssue({ ...depth(), missingFacts: ['원문에 있는 디지털 체험 내용을 빠뜨렸습니다.'] }, draft)).toContain('누락');
});
it.each(['generic', 'context'])('일반 조언이나 주의만 늘린 글은 보류한다: %s', role => {
  expect(contentDepthIssue({ ...depth(), sections: Object.fromEntries(Object.entries(depth().sections).map(([key, check]) => [key, { ...check, role }])) }, draft)).not.toBeNull();
});
it.each([-1, 99, 0.5])('본문에 없는 문단 번호를 거절한다: %s', paragraphIndex => {
  const value = depth(); value.sections[0].paragraphIndex = paragraphIndex;
  expect(contentDepthIssue(value, draft)).not.toBeNull();
});
it('중복 본문 번호로 검사 누락을 숨길 수 없다', () => {
  const value = depth(); value.sections[1].sectionIndex = 0;
  expect(contentDepthIssue(value, draft)).toContain('중복');
});
it.each(['', '충분합니다.'])('판정 이유가 빈약하면 보류한다: %s', reason => {
  const value = depth(); value.sections[0].reason = reason;
  expect(contentDepthIssue(value, draft)).toContain('부족');
});
it('동일 문단을 복제해 구체적인 정보 개수를 늘릴 수 없다', () => {
  const repeated = { ...draft, sections: draft.sections.map(section => ({ ...section, paragraphs: draft.sections[0].paragraphs })) };
  expect(contentDepthIssue(depth(), repeated)).toContain('부족');
});
it('본문 여섯 부분에서 구체적 정보가 두 부분뿐이면 보류한다', () => {
  const expanded = { ...draft, sections: [...draft.sections, ...draft.sections] };
  const review = contentDepthFixture(6); Object.values(review.sections).forEach((check, i) => { if (i > 1) check.role = 'context'; });
  expect(contentDepthIssue(review, expanded)).toContain('부족');
});
it('응답 형식에서도 모든 본문 검사를 요구한다', () => {
  const schema = contentDepthSchema(draft);
  expect(schema.required).toEqual(['missingFacts', 'sections']);
  expect(schema.properties.sections.required).toEqual(['0', '1', '2']);
  expect(schema.properties.sections.additionalProperties).toBe(false);
  expect(Object.values(schema.properties.sections.properties).map(item => item.properties.paragraphIndex.enum)).toEqual([[0], [0], [0]]);
});

function enqueue(contentDepth: unknown, input = draft, originalValue = true) {
  const generated = { ...input, sections: input.sections.map(({ heading, paragraphs }, quoteIndex) => ({ heading, paragraphs, quoteIndex, caseIndex: -1 })) };
  const quality = Object.fromEntries(['scope', 'timeliness', 'usefulness', 'clarity', 'nonRepetition', 'coverage'].map(key =>
    [key, { passed: true, reason: '학습 자료와 디지털 체험을 구분하고 관람 시간의 확인 범위를 설명했습니다.', excerptIndex: 1 }]));
  mock.call.mockResolvedValueOnce(JSON.stringify(generated)).mockResolvedValueOnce(JSON.stringify({ supported: true,
    originalValue, issues: [], quality, contentDepth,
    checks: [0, 1, 2, 3].map(part => ({ part, supported: true, quoteIndex: Math.max(0, part - 1) })) }));
}
// 특별재난지역 밖에서 납부기한과 압류 유예의 상한이 다릅니다.
const taxSource = { title: '서귀포 우박 피해 납세자, 국세 신고·납부기한 최대 2년 연장',
  url: 'https://www.korea.kr/news/policyNewsView.do?newsId=148978760', hash: '세정지원', publishedAt: '2026-12-24',
  body: '특별재난지역은 국세 납부기한을 최대 2년까지 연장할 수 있다. 특별재난지역이 아닌 경우에는 최대 9개월까지 납부기한 연장을 신청할 수 있다. 체납액 압류유예나 압류 재산 매각유예는 최대 2년까지 가능하며 특별재난지역이 아닌 경우에는 최대 1년까지 신청할 수 있다.' };
const taxDraft = (outside: string): NewsDraft => ({ kind: 'change', title: taxSource.title,
  audience: '우박 피해를 입은 서귀포시 납세자', question: '세금 납부와 압류 유예의 신청 한도는 어떻게 다른가요?',
  answer: '피해를 본 납세자는 국세 납부기한 연장과 압류 유예를 구분해 신청할 수 있습니다.',
  sections: [
    { heading: '특별재난지역의 지원', quote: '', paragraphs: ['특별재난지역에서는 납부기한 연장과 압류·매각 유예를 각각 최대 2년까지 신청할 수 있습니다. 신청 가능한 상한과 실제로 유예받는 기간은 구분해야 합니다.'] },
    { heading: '납부기한 연장', quote: '', paragraphs: ['특별재난지역 밖의 피해 납세자는 납부기한 연장을 최대 9개월까지 신청할 수 있습니다. 세금을 내야 하는 날짜를 늦추는 조치입니다.'] },
    { heading: '체납액과 압류 재산', quote: '', paragraphs: ['체납액 압류나 압류 재산 매각을 미루는 절차는 세금을 낼 기한 자체를 연장하는 것과 다릅니다. ' + outside] },
  ] });
it.each([true, false])('서귀포 해설과 핵심 조건이 함께 부족하면 한 번만 재작성하고 유예 한도를 재검사한다: %s', async fixed => {
  const weak = taxDraft('재산을 매각하는 단계에 해당하는지 살펴야 합니다.');
  enqueue({ ...depth(), missingFacts: ['지역별 유예 한도'] }, weak, false);
  enqueue(depth(), fixed ? taxDraft('특별재난지역 밖에서는 압류·매각 유예를 최대 1년까지 신청할 수 있습니다.') : weak);
  const result = generateVerifiedNews(taxSource);
  if (fixed) await expect(result).resolves.toHaveProperty('contentDepth');
  else await expect(result).rejects.toThrow('압류');
  expect(mock.call.mock.calls[2][0].prompt).toContain('두 절차의 차이');
  expect(mock.call).toHaveBeenCalledTimes(4);
});
it('기간을 한 문장에 뒤섞어도 잘못된 두 한도를 통과시키지 않는다', async () => {
  const mixed = taxDraft('특별재난지역 밖은 납부기한 연장이 최대 1년, 압류·매각 유예가 최대 9개월입니다.');
  mixed.sections[1].paragraphs[0] = mixed.sections[1].paragraphs[0].replace('9개월', '1년');
  enqueue(depth(), mixed); enqueue(depth(), mixed);
  await expect(generateVerifiedNews(taxSource)).rejects.toThrow('압류');
  expect(mock.call).toHaveBeenCalledTimes(4);
});
function prepare(contentDepth: unknown) {
  enqueue(contentDepth);
  return generateVerifiedNews({ title: '한글 전시 안내', body: quotes.join(' '), hash: '원문식별값',
    publishedAt: '2026-10-06', url: 'https://www.korea.kr/news/policyNewsView.do?newsId=148972999' });
}
it('생성부터 별도 검수까지 통과하고 내용 판정도 반환한다', async () => {
  await expect(prepare(depth())).resolves.toHaveProperty('contentDepth', depth());
  expect(mock.call).toHaveBeenCalledTimes(2);
  expect(mock.call.mock.calls[0][0].prompt).toContain('문화·여행·행사형');
  expect(mock.call.mock.calls[1][0].responseSchema.schema.required).toContain('contentDepth');
});

const awardSource = { title: '방송대상 시상식', hash: '원문식별값', publishedAt: '2026-10-06',
  url: 'https://www.korea.kr/news/policyNewsView.do?newsId=148977736',
  body: '대상 수상작은 지역의 일상을 다룬 다큐멘터리입니다. 국민심사단의 본심 평가 반영 비율을 지난해보다 높였습니다. 시상식은 서울에서 열렸습니다.' };
const awardDraft: NewsDraft = { kind: 'report', title: '방송대상 수상작과 국민심사단의 역할',
  question: '방송대상에서 시청자의 평가는 어떻게 쓰였나요?', audience: '방송대상 결과에 관심 있는 시청자',
  answer: '지역 주민의 삶을 보여 준 다큐멘터리가 대상을 받았습니다. 본심에서는 국민심사단의 평가가 이전보다 더 크게 반영됐습니다.',
  sections: [
    { heading: '대상을 받은 작품', paragraphs: ['지역에서 살아가는 사람들의 평범한 하루를 담은 작품이 대상으로 선정됐습니다. 다큐멘터리라는 형식으로 지역의 일상을 전한 방송입니다.'], quote: '' },
    { heading: '본심과 국민의 평가', paragraphs: ['시청자가 참여한 국민심사단은 본심에서 작품을 평가했습니다. 지난해와 비교하면 이들의 평가가 결과에 미치는 비중이 더 커졌습니다.'], quote: '' },
    { heading: '시상식이 열린 곳', paragraphs: ['시상식이 열린 도시는 서울입니다. 행사가 열린 곳과 수상한 다큐멘터리의 소재가 된 지역은 구분해서 볼 필요가 있습니다.'], quote: '' },
  ] };
function awardReview(sufficient: boolean) {
  const review = depth();
  review.sections[0].reason = '대상 다큐멘터리가 다룬 지역 주민의 일상을 설명합니다.';
  review.sections[1].reason = '국민심사단의 본심 평가 비중 변화를 설명합니다.';
  review.sections[1].role = sufficient ? 'specific' : 'context';
  review.sections[2].reason = '시상식이 열린 도시를 소개한 배경 문단입니다.';
  return review;
}
it('방송대상은 배경 판정을 자동 승격하지 않고 한 번 다시 쓴 뒤 사실과 내용까지 재검수한다', async () => {
  const weak = structuredClone(awardDraft);
  weak.sections[1].paragraphs = ['국민심사단이 참여한 방송대상 행사였습니다. 국민이 심사에 함께했다는 점도 이번 시상식의 배경으로 소개됐습니다.'];
  enqueue(awardReview(false), weak);
  enqueue(awardReview(true), awardDraft);
  const result = await generateVerifiedNews(awardSource);
  expect(result.sections[1].paragraphs).toEqual(awardDraft.sections[1].paragraphs);
  expect(result.reviewAudit.events).toEqual(expect.arrayContaining([
    expect.objectContaining({ attempt: 1, stage: 'contentDepth', status: 'held' }),
    { attempt: 2, stage: 'facts', status: 'passed' }, { attempt: 2, stage: 'contentDepth', status: 'passed' },
  ]));
  expect(mock.call.mock.calls[2][0].prompt).toContain('심사 방식');
  expect(mock.call).toHaveBeenCalledTimes(4);
});
it('방송대상 재작성도 부족하면 세 번째 시도 없이 보류한다', async () => {
  enqueue(awardReview(false), awardDraft);
  const changed = structuredClone(awardDraft);
  changed.sections[1].paragraphs[0] += ' 본심에서의 변화입니다.';
  enqueue(awardReview(false), changed);
  await expect(generateVerifiedNews(awardSource)).rejects.toThrow('구체적인 정보가 부족');
  expect(mock.call).toHaveBeenCalledTimes(4);
});
it('제목과 띄어쓰기만 바꾼 재작성은 판정만 다시 받아 합격할 수 없다', async () => {
  const unchanged = structuredClone(awardDraft);
  unchanged.title = '방송대상 심사 방식과 수상작 소개';
  unchanged.sections[1].paragraphs[0] += ' ';
  enqueue(awardReview(false), awardDraft);
  enqueue(awardReview(true), unchanged);
  await expect(generateVerifiedNews(awardSource)).rejects.toThrow('본문이 그대로');
  expect(mock.call).toHaveBeenCalledTimes(3);
});
it('시상식도 핵심 누락이 있으면 보류하고 다른 주제는 재작성 범위를 넓히지 않는다', async () => {
  enqueue({ ...awardReview(false), missingFacts: ['수상작 누락'] }, awardDraft);
  await expect(generateVerifiedNews(awardSource)).rejects.toThrow('누락');
  await expect(prepare(awardReview(false))).rejects.toThrow('구체적인 정보가 부족');
  expect(mock.call).toHaveBeenCalledTimes(4);
});
it.each([undefined, { ...depth(), missingFacts: ['원문의 체험 내용을 빠뜨렸습니다.'] }])
('기존 품질 검사가 전부 합격해도 내용 검사 누락·실패는 공개하지 않는다', async review => {
  await expect(prepare(review)).rejects.toThrow(/내용 충실도|중요한 내용/);
  expect(mock.call).toHaveBeenCalledTimes(2);
});
it('심사 반영 비율은 전년과 올해의 수치를 같은 설명에서 대조한다', async () => {
  const { awardRatioIssue } = await import('@/lib/news-publication/content-depth');
  const body = '국민심사단을 선발해 평가했으며, 평가 결과의 반영 비율도 지난해 10%에서 올해 20%로 확대됐다.';
  const check = (p: string) => awardRatioIssue('방송대상 시상식', body, { sections: [{ paragraphs: [p] }] });
  expect(check('국민심사단의 최종 선정 반영 비율도 20%로 확대되었습니다.')).toContain('전년');
  expect(check('국민심사단 반영 비중은 지난해 20%에서 올해 10%로 바뀌었다.')).toContain('전년');
  expect(check('전문가 심사 반영 비율은 지난해 10%에서 올해 20%로 올랐다.')).toContain('전년');
  expect(check('국민심사단이 참여했다. 전문가 심사 비율은 지난해 10%에서 올해 20%로 올랐다.')).toContain('전년');
  expect(check('국민심사단의 평가 비중은 지난해 10%에서 올해 20%로 올랐다.')).toBeNull();
  expect(check('국민심사단 평가에 올해 20%를 반영했다. 지난해에는 10%였다.')).toBeNull();
  expect(awardRatioIssue('채용', body, awardDraft)).toBeNull();
});
it('방송대상 전년 수치를 빠뜨린 초안은 사실 검사 전에 한 번만 재작성한다', async () => {
  const source = { ...awardSource, body: awardSource.body + ' 국민심사단의 평가 반영 비율도 지난해 10%에서 올해 20%로 확대됐다.' };
  const corrected = structuredClone(awardDraft);
  corrected.sections[1].paragraphs = ['국민심사단의 평가가 차지하는 비중은 지난해 10%에서 올해 20%로 커졌습니다. 본심에서 시청자의 의견을 반영하는 방식입니다.'];
  mock.call.mockResolvedValueOnce(JSON.stringify({ ...awardDraft, sections: awardDraft.sections.map(({heading, paragraphs}, quoteIndex) =>
    ({ heading, paragraphs, quoteIndex, caseIndex: -1 })) }));
  enqueue(awardReview(true), corrected);
  const result = await generateVerifiedNews(source);
  expect(result.sections[1].paragraphs).toEqual(corrected.sections[1].paragraphs);
  expect(mock.call).toHaveBeenCalledTimes(3);
  expect(mock.call.mock.calls[1][0].prompt).toContain('전년과 올해');
});
