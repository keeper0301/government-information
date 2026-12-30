import { expect, it } from 'vitest';
import { combinedRetryGuidance } from '@/lib/news-publication/retry-guidance';
import { newsDraftIssue, newsNumbersOf } from '@/lib/news-publication/validation';
import { makeCopyRepair } from '@/lib/news-publication/copy-repair';
it('퍼센트 표기만 통일하고 단위 누락·퍼센트포인트는 구분한다', () => {
  expect(['20퍼센트 이상', '1.5 퍼센트', '20', '20퍼센트포인트', '20%p'].flatMap(newsNumbersOf)).toEqual(['20%', '1.5%', '20', '20%p', '20%p']);
});
const source = '의무복무 병사는 5000만 원 한도의 단체 보험을 지원합니다. 전역 이후에는 5세대 실손보험 수준을 기준으로 안내합니다.';
const draft = (amount = '5000만 원', generation = '5세대') => ({
  kind: 'change' as const, title: '군 복무 청년 보험 안내의 보장 기준 비교',
  question: '보험 한도와 전역 후 보장 기준은 어떻게 구분하나요?',
  answer: '보장 한도와 보험 세대의 숫자를 서로 다른 기준으로 읽으세요.', audience: '군 복무 청년',
  sections: [
    { heading: '단체 보험의 금액', quote: '의무복무 병사는', paragraphs: [
      `단체 보험의 한도는 ${amount}입니다. 한도는 개인에게 같은 금액을 지급한다는 약속과 구별해서 읽어야 합니다. 키피오의 제안: 보장 항목과 최고 한도를 나누어 적고 개인의 지급 여부를 이 설명만으로 확정하지 마세요.`] },
    { heading: '전역 후 보험 기준', quote: '전역 이후에는', paragraphs: [
      `전역 이후의 안내는 ${generation} 실손보험 수준을 기준으로 합니다. 보험 세대의 숫자는 병사의 나이를 뜻하지 않습니다. 키피오의 제안: 복무 중 단체 보험과 전역 후 보장 기준을 서로 다른 항목으로 비교하세요.`] },
    { heading: '정보를 비교하는 방법', quote: '보험을 지원합니다.', paragraphs: [
      '키피오의 제안: 원문에서 확인한 보장 항목과 설명의 범위를 비교하세요. 이 글은 새로운 신청 조건을 만드는 안내가 아니며, 기관이 발표하지 않은 서류나 신청 절차를 추측해 추가하지 않습니다.'] },
  ],
});
it('원문의 보험 세대 숫자는 나이 단위와 구별한다', () => {
  expect(newsDraftIssue(draft(), source)).toBeNull();
  expect(newsDraftIssue(draft('5000만 원', '5세'), source)).toContain('확인하지 못한 숫자: 5세');
});
it('금액 단위 변환은 보류하면서 같은 금액의 원문 표기로 해당 문단만 수정 안내한다', () => {
  const issue = newsDraftIssue(draft('5천만 원'), source)!;
  expect(issue).toContain('확인하지 못한 숫자: 5천만원');
  expect(issue).toContain('5천만원 → 5000만원');
  const repair = makeCopyRepair(draft('5천만 원'), source, issue)!;
  expect(repair.targets.map(target => target.sectionIndex)).toEqual([0]);
  expect(repair.prompt).not.toContain('5세 →');
});
it.each(['단체 보험은 6000만 원을 지원합니다.', '단체 보험은 5000만 원 또는 0.5억 원을 지원합니다.'])('다른 금액이나 중복 원문 표기에서는 수정 표기를 추측하지 않는다: %s', body => {
  const changedSource = source.replace('의무복무 병사는 5000만 원 한도의 단체 보험을 지원합니다.', body);
  const changedDraft = draft('5천만 원'); changedDraft.sections[0].quote = '단체 보험은';
  changedDraft.sections[2].quote = '지원합니다.';
  const issue = newsDraftIssue(changedDraft, changedSource)!;
  expect(issue).toContain('확인하지 못한 숫자');
  expect(issue).not.toContain('→');
  expect(makeCopyRepair(changedDraft, changedSource, issue)).toBeNull();
});
it('원문과 같은 천만 원 표기는 인정하며 금액이 바뀌면 보류한다', () => {
  const sameUnitSource = source.replace('5000만 원', '5천만 원');
  expect(newsDraftIssue(draft('5천만 원'), sameUnitSource)).toBeNull();
  expect(newsDraftIssue(draft('6천만 원'), sameUnitSource)).toContain('확인하지 못한 숫자: 6천만원');
});
// Value: protects=원과 억원으로 표시한 유일한 동액 원문을 수정 안내로 보존함;
// fails_when=원 또는 억원 환산 계수가 바뀌거나 소수 억원을 읽지 못함;
// why_new=기존 성공 안내는 만원만 검사하며 억원은 중복 거절에만 등장함; seam=none
it.each(['50000000원', '0.5억원'])('유일한 같은 금액의 원문 표기 %s를 안내하고 오류 문단만 선택한다', original => {
  const body = source.replace('5000만 원', original);
  const value = draft('5천만 원');
  const issue = newsDraftIssue(value, body)!;
  expect(issue).toContain('확인하지 못한 숫자: 5천만원');
  expect(issue).toContain(`5천만원 → ${original}`);
  expect(makeCopyRepair(value, body, issue)?.targets.map(target => target.sectionIndex)).toEqual([0]);
});
// Value: protects=안전한 동액만 안내하고 정밀도를 보장하지 못하는 대형 금액은 보류함;
// fails_when=안전 정수 검사들을 제거해 범위 밖 금액도 동액으로 안내함;
// why_new=기존 금액 자료는 모두 안전 정수 범위 안에 있음; seam=none
it.each([
  { shortened: '900719925천만원', original: '9007199250000000원', safe: true },
  { shortened: '900719926천만원', original: '9007199260000000원', safe: false },
])('금액 비교의 안전 정수 경계를 실제 숫자 검사에서 지킨다: $shortened', ({ shortened, original, safe }) => {
  const body = source.replace('5000만 원', original);
  const value = draft(shortened);
  const issue = newsDraftIssue(value, body)!;
  expect(issue).toContain(`확인하지 못한 숫자: ${shortened}`);
  if (safe) {
    expect(issue).toContain(`${shortened} → ${original}`);
    expect(makeCopyRepair(value, body, issue)?.targets.map(target => target.sectionIndex)).toEqual([0]);
  } else {
    expect(issue).not.toContain('→');
    expect(makeCopyRepair(value, body, issue)).toBeNull();
  }
});
// 실제 지우개 서비스에서 작성 당시 나이와 동의 조건은 서로 다른 기준입니다.
const privacySource = source + ' 지우개 서비스는 만 19세 미만 시기에 자신이 작성한 게시물의 삭제를 지원한다. 만 14세 미만은 법정대리인 동의가 필요하다.';
const privacyDraft = (rule: string) => {
  const value = draft();
  value.title = '지우개 서비스 신청 및 보호자 동의 기준';
  value.sections[0].paragraphs.push(rule);
  return value;
};
it.each([
  '만 14세 미만은 보호자 동의가 필요합니다. 본인 게시물을 삭제할 수 있습니다.',
  '만 19세 미만은 보호자 동의가 필요합니다. 만 14세 미만에 작성한 글이 대상입니다.',
  '현재 만 19세 미만인 신청자가 대상입니다. 만 14세 미만은 보호자 동의가 필요합니다.',
])('작성 당시의 나이를 빠뜨리거나 동의 연령과 바꾸면 보류한다: %s', text => {
  expect(newsDraftIssue(privacyDraft(text), privacySource)).toContain('작성 당시');
});
it('이름을 생략하고 근거 인용에만 작성 시점이 남아도 누락을 찾는다', () => {
  const value = privacyDraft('본인이 작성한 게시물은 삭제를 신청할 수 있습니다.');
  value.title = '아동·청소년 게시물 삭제 신청 및 보호자 동의';
  value.sections[0].quote = '만 19세 미만 시기에 자신이 작성한 게시물';
  expect(newsDraftIssue(value, privacySource)).toContain('작성 당시');
});
it('작성 연령을 놓친 초안은 함께 복사한 문단도 안내한다', () => {
  const text = '이용자가 올린 개인정보가 포함된 게시물을 지우고 싶을 때 기관이 삭제 요청에 필요한 절차를 설명하고 신청을 돕습니다.';
  const value = privacyDraft(text), body = privacySource + ' ' + text;
  const reason = newsDraftIssue(value, body)!;
  expect(reason).toContain('작성 당시');
  expect(combinedRetryGuidance(reason, value, body)).toContain('1부 2문단');
});
it('작성 시점을 먼저 쓰는 문장도 나이가 정확하면 인정한다', () => {
  const value = privacyDraft('게시물 작성 당시 만 19세 미만이어야 합니다. 만 14세 미만은 동의가 필요합니다.');
  expect(newsDraftIssue(value, privacySource)).toBeNull();
});
it('작성 당시의 나이와 동의 조건을 구분하면 통과한다', () => {
  const value = privacyDraft('본인이 만 19세 미만일 때 작성한 글이 대상입니다. 만 14세 미만은 보호자 동의가 필요합니다.');
  expect(newsDraftIssue(value, privacySource)).toBeNull();
});
it.each([['미만', '이하'], ['이하', '미만'], ['이상', '초과'], ['초과', '이상'], ['미만', ''], ['미만', '미만 제외']])(
  '연령 경계가 %s에서 %s로 바뀌면 보류한다', (original, changed) => {
    const body = source + ` 만 14세 ${original}은 동의가 필요하다.`;
    expect(newsDraftIssue({ ...draft(), audience: `만 14세 ${changed}인 신청자` }, body)).toContain('숫자');
  });
// 나이 범위는 양 끝이 같은 한 쌍이어야 합니다. 다른 조건의 숫자를 빌리지 않습니다.
const ageSource = source + ' 신청 대상은 15~69세입니다. 별도 교육 대상은 18세부터 34세까지입니다.';
const youthSource = source + ' 청년 근로자의 나이 요건은 만 15세 이상부터 34세 이하까지입니다.';
it.each([
  '15세부터 34세까지', '15~34세', '15세 이상부터 34세 이하까지',
  '15세 이상 34세 이하', '15세 이상, 34세 이하', '15세 이상이고 34세 이하',
  '15세부터 만 34세까지', '15세 이상부터 만 34세 이하까지', '15세 이상 만 34세 이하',
])('양끝을 포함한 연령 범위를 대조한다: %s', age => {
  expect(newsDraftIssue({ ...draft(), audience: '대상은 만 ' + age + '입니다.' }, youthSource)).toBeNull();
});
it.each([
  '15세 이상부터 34세 미만까지', '15세 초과부터 34세 이하까지', '15~35세', '15세 이상', '34세 이하',
  '15세 이상 만 34세 미만', '15세 초과, 34세 이하', '15세 이상 또는 34세 이하',
  '15세 이상이고 35세 이하', '15세 이상인 신청자와 만 34세 이하인 배우자',
  '15세 이상, 34세 이하 중 하나', '15세 이상 34세 이하가 아닌 사람', '15세 이상 34세 이하 제외',
])('다른 범위는 보류한다: %s', age => {
  expect(newsDraftIssue({ ...draft(), audience: '대상은 만 ' + age + '입니다.' }, youthSource)).toContain('숫자');
});
it('원문이 짧은 연령 표기여도 범위를 통째로 비교하고 서로 다른 대상의 나이를 합치지 않는다', () => {
  const candidate = { ...draft(), audience: '대상은 만 15세 이상 만 34세 이하입니다.' };
  expect(newsDraftIssue({ ...candidate, audience: '대상은 15~34세입니다.' }, source + ' 만 15세 이상 34세 이하입니다.')).toBeNull();
  expect(newsDraftIssue(candidate, source + ' 자녀는 15세 이상, 부모는 34세 이하입니다.')).toContain('숫자');
  expect(newsDraftIssue(candidate, ageSource)).toContain('숫자');
});
it('청약저축의 원문 기간만 복원하고 다른 공제와 다른 조건은 그대로 보류한다', async () => {
  const { restoreSourcePeriod } = await import('@/lib/news-publication/source-period');
  const original = '총급여 7000만 원 이하인 근로자가 1월 1일부터 12월 31일까지 계속 무주택인 세대주로서 본인 명의 주택청약종합저축에 납입했다면 납입액(연간 300만 원 한도)의 40%를 소득공제받는다.';
  const text = '총급여 7000만 원 이하이면서 1년 내내 무주택을 유지한 세대주가 본인 이름으로 청약저축에 부은 금액의 40%를 공제해 줍니다.';
  const input = { sections: [{ paragraphs: [text], quote: text }] };
  expect(restoreSourcePeriod(input, original)).toEqual({ sections: [{ paragraphs: [expect.stringContaining('연간 300만 원')], quote: text }] });
  expect(JSON.stringify(restoreSourcePeriod(input, original))).toContain('1월 1일부터 12월 31일까지');
  expect(input.sections[0].paragraphs[0]).toBe(text);
  expect(restoreSourcePeriod(input, original + ' ' + original.replace('12월', '11월'))).toEqual(input);
  const value = draft();
  value.sections[0].paragraphs.push(text);
  const body = source + ' ' + original;
  expect(newsDraftIssue(value, body)).toContain('1년');
  expect(newsDraftIssue(restoreSourcePeriod(value, body), body)).toBeNull();
  for (const other of ['7000', '40%', '12월 31일', '계속', '본인 명의', '주택청약종합저축']) {
    expect(restoreSourcePeriod(input, original.replace(other, '다른 조건'))).toEqual(input);
  }
  for (const other of ['1년', '청약저축', '세대주', '이하', '무주택', '40%']) {
    const changed = { sections: [{ paragraphs: [text.replace(other, '다른 조건')] }] };
    expect(restoreSourcePeriod(changed, original)).toEqual(changed);
  }
});
it.each(['15~69세', '15세 ~ 69세', '15세부터 69세까지', '15~69세 대상', '15세부터 69세까지 대상', '18~34세'])('같은 연령 범위의 표기를 인정한다: %s', age => {
  const value = { ...draft(), audience: `신청 대상은 ${age}입니다.` };
  expect(newsDraftIssue(value, ageSource)).toBeNull();
});
it.each(['15~34세', '18세부터 69세까지', '69세부터 18세까지', '15세 이상', '15세부터 68세까지', '15~69세대', '15~69세 미만', '15세 이상 69세 미만'])(
  '다른 조건의 나이 조합이나 잘못된 단위를 보류한다: %s', age => {
    expect(newsDraftIssue({ ...draft(), audience: `대상은 ${age}입니다.` }, ageSource)).toContain('확인하지 못한 숫자');
  });

it('연령 범위가 같으면 금액만 고치고, 범위가 다르면 부분 수정을 중단한다', () => {
  const value = { ...draft('5천만 원'), audience: '대상은 15세부터 69세까지입니다.' };
  value.sections[1].paragraphs.push('별도 교육은 18~34세를 대상으로 합니다.');
  const issue = newsDraftIssue(value, ageSource)!;
  expect(issue).toContain('5천만원 → 5000만원');
  expect(makeCopyRepair(value, ageSource, issue)?.targets.map(target => target.sectionIndex)).toEqual([0]);
  value.sections[1].paragraphs[1] = '별도 교육은 15~34세를 대상으로 합니다.';
  expect(makeCopyRepair(value, ageSource, issue)).toBeNull();
});
it('실제 청약 문장의 누락 한도를 원문에서 복원하되 다른 조건은 덮어쓰지 않는다', async () => {
  const { restoreSourcePeriod, savingsIssue } = await import('@/lib/news-publication/source-period');
  const rule = '총급여 7000만 원 이하인 근로자가 1월 1일부터 12월 31일까지 계속 무주택인 세대주로서 본인 명의 주택청약종합저축에 납입했다면 납입액(연간 300만 원 한도)의 40%를 소득공제받는다.';
  const text = rule.replace('(연간 300만 원 한도)', '').replace('받는다.', '받을 수 있습니다.');
  const input = { sections: [{ paragraphs: [text] }] };
  const result = restoreSourcePeriod(input, rule) as typeof input;
  expect(result.sections[0].paragraphs[0]).toContain('연간 300만 원');
  expect(savingsIssue(result, rule)).toBeNull();
  expect(savingsIssue(input, rule)).toContain('청약');
  expect(makeCopyRepair(result, rule)).toBeNull();
  expect(restoreSourcePeriod(input, rule + ' ' + rule)).toEqual(input);
  for (const extra of ['월세 연간 300만 원 한도.', '월세는 연간 300만 원 한도입니다.']) {
    expect(savingsIssue({ sections: [{ paragraphs: [text + ' ' + extra] }] }, rule)).toContain('청약');
  }
  const wrong = { sections: [{ paragraphs: [text.replace('7000', '6000')] }] };
  expect(restoreSourcePeriod(wrong, rule)).toEqual(wrong);
  expect(savingsIssue({ sections: [{ paragraphs: ['월세 연간 300만 원 한도', text] }] }, rule)).toContain('청약');
});
