// 1년이라는 기간만으로 시작일을 추정하지 않습니다. 원문과 초안의 조건이 한 문장 안에서 맞아야 합니다.
const official = /^총급여(\d+)만원이하인근로자가1월1일부터12월31일까지계속무주택인세대주로서본인명의주택청약종합저축에납입했다면납입액\(연간(\d+)만원한도\)의(\d+)%를소득공제받는다$/u;
const paraphrase = /^총급여(\d+)만원이하이면서1년내내무주택을유지한세대주가본인이름으로(?:주택청약종합저축|청약저축)에부은금액의(\d+)%를(?:소득)?공제해줍니다\.?$/u;

function savingsRule(body: string) {
  const rules = body.split(/[.!?。]/u).map(sentence => sentence.replace(/\s+/gu, ''))
    .filter(sentence => sentence.includes('주택청약종합저축') && sentence.includes('총급여'));
  return rules.length === 1 ? official.exec(rules[0]) : null;
}

// 원문의 조건이 유일하고 초안에서 한도만 빠진 경우에 한해 복원합니다.
const withoutLimit = /^총급여(\d+)만원이하인근로자가1월1일부터12월31일까지계속무주택인세대주로서본인명의주택청약종합저축에납입했다면납입액의(\d+)%를소득공제받을수있습니다\.?$/u;

export function restoreSourcePeriod(value: unknown, body: string): unknown {
  if (!value || typeof value !== 'object' || !('sections' in value) || !Array.isArray(value.sections)) return value;
  const rule = savingsRule(body);
  if (!rule) return value;
  // 인용문과 제목은 건드리지 않습니다. 숫자·복사·사실 대조는 복원한 본문에도 그대로 적용합니다.
  const [, salary, limit, rate] = rule;
  function restore(text: unknown) {
    if (typeof text !== 'string') return text;
    const compact = text.replace(/\s+/gu, '');
    const match = paraphrase.exec(compact) ?? withoutLimit.exec(compact);
    if (!match || match[1] !== salary || match[2] !== rate) return text;
    return `본인 명의 주택청약종합저축 납입액은 연간 ${limit}만 원 한도로 ${rate}%를 소득공제받을 수 있습니다. 총급여 ${salary}만 원 이하인 근로자로서 1월 1일부터 12월 31일까지 계속 무주택인 세대주가 대상입니다.`;
  }
  return { ...value, sections: value.sections.map(section =>
    Array.isArray(section?.paragraphs) ? { ...section, paragraphs: section.paragraphs.map(restore) } : section) };
}

type BodySections = { sections: { paragraphs: string[] }[] };

// 다른 공제의 숫자나 검수용 인용문으로 청약 설명의 누락을 채울 수 없습니다.
export function savingsIssue(draft: BodySections, body: string) {
  const rule = savingsRule(body);
  if (!rule) return null;
  const [, salary, limit, rate] = rule;
  const complete = draft.sections.some(section => section.paragraphs.some(text => {
    const p = text.replace(/\s+/gu, '');
    // 월세 등 다른 항목의 한도·공제율은 같은 문단에 있어도 인정하지 않습니다.
    const terms = p.split(/[.!?。]/u).filter(sentence => /청약(?:종합)?저축/u.test(sentence)
      && !/월세|전세|혼인|입양|출산/u.test(sentence));
    if (!terms.length) return false;
    const cap = new RegExp('(?:연간?' + limit + '만원(?:을|이|까지)?한도|연간?한도(?:는|가)?' + limit + '만원)');
    return terms.some(term => cap.test(term) && new RegExp('(?:^|[^0-9.])' + rate + '%').test(term))
      && p.includes('총급여' + salary + '만원이하') && /(?:^|[^0-9])1월1일(?:부터|[~∼])12월31일/u.test(p)
      && p.includes('무주택') && p.includes('세대주') && /본인(?:이름|명의)/u.test(p);
  }));
  return complete ? null : '청약저축의 급여·무주택 기간·세대주·본인 명의·연간 납입 한도·공제율을 같은 문단에서 원문과 대조하세요. 청약저축 납입액의 연간 한도와 공제율은 청약저축을 명시한 한 문장에 함께 적으세요.';
}
