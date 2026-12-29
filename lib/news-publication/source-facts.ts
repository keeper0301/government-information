import { normalizeSourceText, validSourceQuote } from './validation';

export interface SourceFacts {
  periods: { text: string; quoteIndexes: number[] }[];
  audienceQuoteIndexes: number[];
  cases: { name: string; label: string; quoteIndexes: number[]; interview?: boolean }[];
}

// 나이와 거주 동네를 함께 적은 참여자 소개만 찾습니다. 원문 정보는 공개용 사례 이름에 쓰지 않습니다.
const resident = /(?:^|\s)([가-힣]{2,4})\s*\(\s*(\d{2})(?:세)?(?:\s*[,·]\s*|\s+)[가-힣]{2,8}\s+([가-힣]{2,8}[동읍면리])\s*\)\s*씨(?:는|가|도)/gu;
const participantLabels = ['첫 번째', '두 번째', '세 번째', '네 번째', '다섯 번째', '여섯 번째'];

function residentInterviews(body: string, quotes: string[]): SourceFacts['cases'] {
  const cases: SourceFacts['cases'] = [];
  // 인용 후보에서 빠진 짧은 문장도 화자 전환일 수 있어 원문에서 먼저 이웃 관계를 확인합니다.
  const lines = body.split(/(?<=[.!?。])\s+|\n+/u).map(text => text.trim()).filter(Boolean);
  for (const [i, intro] of lines.entries()) {
    if (!/참여자|참가자|현장에서 만난|함께 센터를 찾은/u.test(intro)) continue;
    const people = [...intro.matchAll(resident)];
    if (people.length !== 1 || !quotes.includes(intro)) continue;
    const [, name, age] = people[0];
    if (Number(age) < 19 || /가명|익명/u.test(intro)) continue;
    const speech = lines[i + 1] ?? '';
    const index = quotes.indexOf(speech);
    if (index < 0 || quotes.lastIndexOf(speech) !== index) continue;
    // 성만 적은 발언은 앞서 소개한 사람의 성과 일치해야 합니다.
    const speaker = /^(?:(?:[^"“]{1,55}다는\s+)?그(?:녀)?는|([가-힣])\s*씨는)\s*["“]/u.exec(speech);
    if (!speaker || /다른|관계자|담당자|씨는.+그는/u.test(speaker[0]) || (speaker[1] && speaker[1] !== name[0])) continue;
    // 여는 따옴표를 닫는 표시로 잘못 세지 않도록 발언 도입부를 제외합니다.
    if (!/.+["”](?:이?라고|라며|며)[^"“”]*(?:말했다|전했다|설명했다|밝혔다)[.!?。]$/u.test(speech.slice(speaker[0].length))) continue;
    if (cases.length >= participantLabels.length) return [];
    const label = `${participantLabels[cases.length]} 참여자`;
    cases.push({ name: label, label, quoteIndexes: [index], interview: true });
  }
  return cases;
}

// 이미 선택한 같은 원문 배열을 사용합니다. 문장을 다시 나눠 근거 번호를 바꾸지 않습니다.
// 기존 가명 사례의 위치를 유지하고 확인된 익명 인터뷰를 그 뒤에 추가합니다.
export function collectSourceFacts(body: string, quotes: string[]): SourceFacts {
  const quoteIndexes = (text: string) => quotes.flatMap((quote, index) =>
    normalizeSourceText(quote).includes(normalizeSourceText(text)) ? [index] : []);
  const periods = [...new Set((body.match(/(?<!\d)\d{1,2}월\s*중/gu) ?? []).map(normalizeSourceText))]
    .map(text => ({ text, quoteIndexes: quotes.flatMap((quote, index) =>
      (quote.match(/(?<!\d)\d{1,2}월\s*중/gu) ?? []).some(period => normalizeSourceText(period) === text) ? [index] : []) }));
  const seenLabels = new Set<string>();
  const cases: SourceFacts['cases'] = [...body.matchAll(/([가-힣]{2,4})\s*\(\s*\d{1,3}세\s*[,·]\s*가명\s*\)/gu)]
    .flatMap(match => {
      const label = normalizeSourceText(match[0]);
      if (seenLabels.has(label)) return [];
      seenLabels.add(label);
      return [{ name: match[1], label, quoteIndexes: quoteIndexes(match[0]) }];
    });
  cases.push(...residentInterviews(body, quotes));
  return { periods, cases, audienceQuoteIndexes: quotes.flatMap((quote, index) => /대상/u.test(quote) ? [index] : []) };
}

// 기존 분할 동작을 유지합니다. 내용을 줄이거나 문장을 잘라내지 않습니다.
function splitLongParagraphs(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.flatMap(text => {
    if (typeof text !== 'string' || text.length <= 240) return [text];
    const paragraphs: string[] = [];
    let paragraph = '';
    for (const sentence of text.split(/(?<=[.!?。])\s+/u)) {
      if (paragraph && paragraph.length + 1 + sentence.length > 240) {
        paragraphs.push(paragraph);
        paragraph = sentence;
      } else paragraph += `${paragraph ? ' ' : ''}${sentence}`;
    }
    if (paragraph) paragraphs.push(paragraph);
    return paragraphs;
  });
}

// 내부 인용 근거는 그대로 두고 독자가 보는 항목만 검사합니다.
function privacyIssue(draft: Record<string, unknown>, sections: unknown[], quotes: string[]) {
  const fields = [draft.title, draft.question, draft.answer, draft.audience];
  for (const section of sections) {
    const part = section as { heading: string; paragraphs: string[] };
    fields.push(part.heading, ...part.paragraphs);
  }
  const visible = fields.filter(text => typeof text === 'string').map(text => text.replace(/\s+/gu, '')).join('|');
  for (const quote of quotes) {
    for (const [, name, age, district] of quote.matchAll(resident)) {
      if (visible.includes(name) || visible.includes(district) || visible.includes(age + '세') || visible.includes(age + '살'))
        return '인터뷰 참여자의 개인정보를 빼고 사례 번호와 발언 근거를 확인하세요.';
    }
  }
  return null;
}

export function prepareSourceDraft(value: unknown, facts: SourceFacts, quotes: string[]): { value: unknown; issue: string | null } {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { sections?: unknown }).sections))
    return { value, issue: null };
  const draft = value as Record<string, unknown> & { sections: unknown[] };
  const sections = draft.sections.map(section => {
    if (!section || typeof section !== 'object') return section;
    const part = section as Record<string, unknown>;
    return { ...part, paragraphs: splitLongParagraphs(part.paragraphs),
      quote: Number.isInteger(part.quoteIndex) ? quotes[part.quoteIndex as number] : undefined };
  });
  const mapped = { ...draft, sections };
  // 앞서 있던 잘못된 본문·인용 형식을 새 사례 번호 오류가 가리지 않습니다.
  const validText = (text: unknown) => typeof text === 'string' && text.trim().length >= 5
    && /[가-힣]/u.test(text) && !/[<>]|https?:\/\//u.test(text);
  if (sections.length < 3 || sections.length > 6 || !sections.every(section => {
    const part = section as Record<string, unknown> | null;
    return part && validText(part.heading) && validSourceQuote(part.quote)
      && Array.isArray(part.paragraphs) && part.paragraphs.length >= 1 && part.paragraphs.length <= 3
      && part.paragraphs.every(validText);
  })) return { value: mapped, issue: null };
  let issue: string | null = privacyIssue(draft, sections, quotes);
  const used = new Set<number>();
  const prepared = sections.map(section => {
    const part = section as Record<string, unknown> & { paragraphs: string[] };
    const caseIndex = part.caseIndex;
    if (!Number.isInteger(caseIndex) || (caseIndex as number) < -1 || (caseIndex as number) >= facts.cases.length) {
      issue ??= '원문 사례 번호가 없거나 범위를 벗어났습니다.';
      return part;
    }
    if (draft.kind !== 'report') {
      if (caseIndex !== -1) issue ??= '신청·변경형 기사의 사례 번호는 일반 본문 표시여야 합니다.';
      return part;
    }
    if (caseIndex === -1) {
      if (facts.cases.some(person => part.paragraphs.some(text => text.includes(person.name))))
        issue ??= '참가 사례 문단에 원문 사례 번호가 필요합니다.';
      return part;
    }
    const person = facts.cases[caseIndex as number];
    if (!person.quoteIndexes.includes(part.quoteIndex as number)) {
      issue ??= '참가 사례는 해당 사람의 원문 근거 번호를 선택해야 합니다.';
      return part;
    }
    if (facts.cases.some(other => other.name !== person.name && part.paragraphs.some(text => text.includes(other.name)))) {
      issue ??= '한 사례 부분에 다른 참가자의 사례가 섞였습니다.';
      return part;
    }
    if (person.interview) {
      if (used.has(caseIndex as number)) issue ??= '인터뷰 사례 번호를 중복 사용했습니다.';
      used.add(caseIndex as number);
    }
    const prefix = `원문에서 소개한 ${person.label}: `;
    return { ...part, paragraphs: part.paragraphs.map(text => text.startsWith(prefix) ? text : prefix + text) };
  });
  if (facts.cases.some((person, index) => person.interview && !used.has(index)))
    issue ??= '인터뷰 참여자의 사례 번호와 해당 발언 근거가 누락됐습니다.';
  return { value: { ...mapped, sections: prepared }, issue };
}
