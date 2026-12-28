// 1년이라는 기간만으로 시작일을 추정하지 않습니다. 원문과 초안의 조건이 한 문장 안에서 맞아야 합니다.
const official = /^총급여(\d+)만원이하인근로자가1월1일부터12월31일까지계속무주택인세대주로서본인명의주택청약종합저축에납입했다면납입액\(연간\d+만원한도\)의(\d+)%를소득공제받는다$/u;
const paraphrase = /^총급여(\d+)만원이하이면서1년내내무주택을유지한세대주가본인이름으로(?:주택청약종합저축|청약저축)에부은금액의(\d+)%를(?:소득)?공제해줍니다\.?$/u;

export function restoreSourcePeriod(value: unknown, body: string): unknown {
  if (!value || typeof value !== 'object' || !('sections' in value) || !Array.isArray(value.sections)) return value;
  const rules = body.split(/[.!?。]/u).map(sentence => sentence.replace(/\s+/gu, ''))
    .filter(sentence => sentence.includes('주택청약종합저축') && sentence.includes('총급여'));
  if (rules.length !== 1) return value;
  const rule = official.exec(rules[0]);
  if (!rule) return value;
  // 인용문과 제목은 건드리지 않습니다. 숫자·복사·사실 대조는 복원한 본문에도 그대로 적용합니다.
  const [, salary, rate] = rule;
  function restore(text: unknown) {
    if (typeof text !== 'string') return text;
    const match = paraphrase.exec(text.replace(/\s+/gu, ''));
    if (!match || match[1] !== salary || match[2] !== rate) return text;
    return text.replace(/1년\s*내내/u, '1월 1일부터 12월 31일까지');
  }
  return { ...value, sections: value.sections.map(section =>
    Array.isArray(section?.paragraphs) ? { ...section, paragraphs: section.paragraphs.map(restore) } : section) };
}
