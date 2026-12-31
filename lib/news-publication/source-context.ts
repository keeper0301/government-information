import type { NewsDraft } from './validation';

type ContextDraft = Pick<NewsDraft, 'title' | 'question' | 'answer' | 'audience'> & {
  sections: { heading: string; paragraphs: string[] }[];
};

export const contextGuidance = '통계는 집계 대상과 기준, 원문이 명시한 해석 한계를 함께 설명하세요. 발표에서 직접 다루지 않은 내용은 기자 해설로 구분하세요.';

// 원문이 범위를 명시한 경우에만 해당 통계나 해설을 인용한 초안을 검사합니다.
export function sourceContextIssue(draft: ContextDraft, source: string): string | null {
  const compact = (text: string) => text.replace(/[\s‘’「」·ㆍ'"]/gu, '');
  const original = compact(source);
  const sections = draft.sections.map(section => compact([section.heading, ...section.paragraphs].join(' ')));
  const parts = [draft.title, draft.answer, draft.question, draft.audience].map(compact).concat(sections);
  const text = parts.join('\n');
  if (original.includes('소년보호사건') && /전체청소년(?:의)?범죄(?:발생률|율).{0,16}(?:동일한지표는아니|의미하지않|뜻하지않|다른지표)/u.test(original)
      && /소년보호사건|(?:특례법|법률)위반.{0,16}\d+건/u.test(text)) {
    const mentions = parts.filter(part => /전체청소년(?:의)?범죄(?:발생률|율)/u.test(part));
    const limit = /전체청소년(?:의)?범죄(?:발생률|율)(?:을|이|은|과|과는|로|과같은|과동일한)?(?:직접|그대로|같은|동일한|서로)?(?:지표가|지표는|지표로)?(?:아니|아닙|뜻하지않|의미하지않|다르|다릅|구분|볼수없|해석할수없)/u;
    if (!/소년보호사건/u.test(text) || !mentions.length ||
        mentions.some(part => !limit.test(part) || /전체청소년(?:의)?범죄(?:발생률|율)이.{0,12}(?:증가|상승|늘었)/u.test(part)))
      return '소년보호사건 건수는 전체 청소년 범죄 발생률과 다른 통계임을 밝혀 주세요.';
    const laws = [/성폭력범죄의처벌등에관한특례법|성폭력처벌법/u, /아동청소년의성보호에관한법률|청소년성보호법|아청법/u];
    for (const law of laws) {
      if (law.test(original) && !law.test(text)) return '두 소년보호사건 통계의 기준이 되는 법률명을 각각 설명하세요.';
    }
  }

  // 제목의 단정을 다른 문단의 주의 문구로 상쇄하지 않습니다.
  if (/포럼.{0,80}(?:대학입시|대입).{0,35}직접다룬것은아니/u.test(original)) {
    for (const part of parts) {
      if (!/입시|대입|수능/u.test(part)) continue;
      if (/포럼(?:에서|은|이).{0,35}(?:입시|대입|수능).{0,24}(?:발표했|확정했|논의했|의결했)/u.test(part)
          || !/기자.{0,35}(?:해설|짚|살펴|덧붙|연결)|직접다루지않|직접다룬것은아/u.test(part))
        return '포럼 발표와 기자의 입시 해설을 해당 부분에서 구분하세요.';
    }
  }
  return null;
}
