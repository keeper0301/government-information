// 원문과 다른 시점으로 읽히는 문장을 보류하고 같은 이유를 재작성에도 전달합니다.
const dateGuide = '발표일과 발행일이 다릅니다. 오늘·어제·내일 대신 발표 당시 기준으로 설명하고 날짜는 추측하지 마세요.';
const noticeGuide = '모바일 전자고지는 시스템 구축 후 전자송달에 동의해야 이용할 수 있다는 조건을 명시하세요.';
const yearGuide = '연도는 원문에 명시된 숫자를 쓰세요. 내년·올해·지난해·작년만 나온 경우 발표 다음 해·발표한 해·발표 전년으로 구분하고 연도 숫자를 추측하지 마세요.';

// 원문 인용과 별도 검수 대상인 국민심사단 비율만 분리하고 나머지 일정은 계속 검사합니다.
function ambiguousYear(text: string, source: string) {
  const relative = /내년|올해|지난해|작년/u;
  if (!relative.test(text)) return false;
  const retirement = /퇴직 시점은 '(작년에|지난해에?|올해에?)'라고 설명합니다\./u;
  let rest = text.replace(retirement, (quote, when) =>
    source.includes(when + ' 퇴직했다는') ? '' : quote);
  if (/국민\s*심사단/u.test(source) && /국민\s*심사단/u.test(rest) && /비중|비율|반영/u.test(rest)) {
    rest = rest.replace(/지난해(?:와\s*비교하면|보다)/gu, '')
      .replace(/(?:지난해|전년)\s*\d+%에서\s*올해\s*\d+%/gu, '');
  }
  return relative.test(rest);
}

export function timingIssue(parts: string[], source: string, publishedAt: string | undefined, reviewDate: string) {
  const planned = /(?:모바일|스마트폰|알림톡)/u.test(source) && /전자\s*고지/u.test(source)
    && /시스템(?:이|을)?\s*구축(?:되면|한\s*뒤|하기로)[^.!?。]{0,100}동의/u.test(source);
  for (const part of parts) {
    if (ambiguousYear(part, source)) return yearGuide;
    if (publishedAt && publishedAt < reviewDate && /(?:오늘|어제|내일)(?:부터|까지|로부터|에|\s+(?:본격|시행|시작|개시|마감|접수))/u.test(part))
      return dateGuide;
    if (!planned) continue;
    for (const sentence of part.split(/[.!?。\n]/u)) {
      if (!/(?:모바일|스마트폰|알림톡|전자\s*고지)/u.test(sentence)
        || !/(?:과태료|고지서|전자\s*고지|모바일\s*고지)/u.test(sentence)) continue;
      const available = /(?:받아\s*볼|받을|열람할|납부할|확인할|이용할|조회할)\s*수\s*있|(?<!불)가능(?:합니다|하다|해요)/u.exec(sentence);
      if (!available) continue;
      // 뒤늦게 붙은 단서와 ‘동의 없이’는 이용 가능 조건으로 인정하지 않습니다.
      const before = sentence.slice(0, available.index);
      const built = /구축(?:되면|한\s*(?:뒤|후)|\s*후)|도입되면/u.test(before);
      const consent = /동의(?:하면|한\s*(?:뒤|후|경우)|해야|해\s|를?\s*거쳐|\s*후)/u.test(before);
      if (!built || !consent) return noticeGuide;
    }
  }
  return null;
}

// 형식 검사가 끝난 초안에서 첫 오류에 가려진 위치만 알려줍니다. 인용문은 검사에서 제외합니다.
export function combinedRetryGuidance(reason: string, draft: import('./validation').NewsDraft, source: string) {
  const privacy = reason.startsWith('인터뷰 참여자의 개인정보를 빼고');
  if (!privacy && reason !== yearGuide && !reason.startsWith('게시물 작성 당시 연령 조건')) return '';
  // 개인정보 검사는 제목·답변 형식 검사보다 먼저 실행될 수 있습니다.
  if (privacy && ![draft.title, draft.question, draft.answer, draft.audience].every(text => typeof text === 'string')) return '';
  const fields = [
    { label: '제목', text: draft.title }, { label: '질문', text: draft.question },
    { label: '핵심 답변', text: draft.answer }, { label: '대상', text: draft.audience },
    ...draft.sections.flatMap((section, index) => [
      { label: `${index + 1}부 제목`, text: section.heading },
      ...section.paragraphs.map((text, i) => ({ label: `${index + 1}부 ${i + 1}문단`, text })),
    ]),
  ];
  const years = fields.filter(field => ambiguousYear(field.text, source)).map(field => field.label);
  const copies = new Set<string>();
  // 최종 검수와 같은 순서로 연결해 문단 경계에 걸친 50자도 양쪽 모두 표시합니다.
  const prose = fields.map(field => field.text).join(' ');
  if (prose.length <= 2600) {
    let start = 0;
    for (const { label, text } of fields) {
      const end = start + text.length;
      for (let i = Math.max(0, start - 49); i < end && i + 50 <= prose.length; i++) {
        if (source.includes(prose.slice(i, i + 50))) {
          copies.add(label);
          break;
        }
      }
      start = end + 1;
    }
  }
  // 참여자 정보와 복사된 원문을 다시 인용하지 않고 위치만 전달합니다.
  if (privacy) return copies.size
    ? '원문 중복 위치: ' + [...copies].join(', ') + '. 실명·정확한 나이·거주 동네는 빼고 발언의 뜻을 유지하며 문장 구조를 바꾸세요.'
    : '';
  return [
    years.length && '연도 확인 위치: ' + years.join(', '),
    copies.size && '원문 중복 위치: ' + [...copies].join(', ') + '. 수치와 조건을 유지하며 문장 구조를 바꾸세요.',
    reason === yearGuide && /지우개\s*서비스/u.test(source)
      && '게시물 작성 당시 연령과 법정대리인 동의 연령을 구분하고 원문에 나온 조건만 설명하세요.',
  ].filter(Boolean).join('\n');
}

// 알려진 실패의 수정 방향만 안내합니다. 원문 대조와 공개 기준은 완화하지 않습니다.
export function newsRetryGuidance(reason: string, caseIndexes: number[] = [-1]) {
  if (reason === dateGuide || reason === noticeGuide || reason === yearGuide) return reason;
  if (reason.startsWith('게시물 작성 당시 연령 조건') || reason.includes('원문 문장을 길게 그대로'))
    return (reason.startsWith('게시물 작성 당시') ? '게시물 작성 당시 연령과 법정대리인 동의 연령을 별개로 설명하세요. ' : '')
      + '필요한 문장만 고치고 답변과 모든 문단을 다시 비교하세요. 원문과 50자 이상 연속해 겹치면 수치와 조건을 보존하고 문장 구조를 바꾸세요.';
  if (reason.includes('사례 번호') || reason.includes('해당 사람의 원문 근거 번호'))
    return `허용 사례 번호: ${caseIndexes.join(', ')}. ` + (caseIndexes.length === 1
      ? '연결할 사례 근거가 없으므로 모든 부분에 caseIndex=-1을 사용하세요. 원문에 없는 인물이나 사례를 만들지 마세요.'
      : '일반 부분과 신청·변경형은 caseIndex=-1입니다. 행사형 사례는 해당 사람의 번호와 그 사람의 quoteIndexes에 있는 근거 번호를 함께 고르세요. '
        + 'interview=true이면 소개 문장이 아닌 본인의 발언을 선택하고 각 참여자를 한 부분씩 설명하세요. 제목·답변·본문에서 실명과 정확한 나이, 거주 동네를 빼세요. '
        + '첫 문단을 포함한 모든 공개 문구에서 원문과 50자 이상 연속해서 겹치지 않도록 수치와 조건을 유지하며 문장 구조를 바꾸세요.');
  if (reason === explanationIssue)
    return '원문에서 확인되는 대상과 조건이 실제 선택에 미치는 차이를 구체적으로 해설하세요. 일반적인 준비 조언이나 단순 요약을 반복하지 말고 원문에 없는 사례·수치·자격은 만들지 마세요.';
  if (reason.includes('작성·개발 작업 지시'))
    return '작성자·개발자에게 지시하는 문장을 독자용 사실 설명으로 다시 쓰세요. 문장을 단순 삭제해 원문의 핵심 조건이나 내용을 누락하지 마세요. 다시 작성한 글 전체에 같은 사실·충실도 검사를 적용합니다.';
  if (reason.includes('원문에서 확인하지 못한 숫자') || reason.includes('숫자와 단위'))
    return '공식 발표일의 월을 원문의 일자에 덧붙이지 마세요. 날짜·숫자·단위는 해당 사실을 설명하는 원문 표현 그대로 보존하고, 맥락으로 추정해야 하는 월이나 연도는 추가하지 마세요.';
  return '';
}

export const explanationIssue = '자체 해설이 부족해 보류됐습니다.';
export const newsDraftResponse = (caseIndexes: number[]) => ({ name: 'policy_news_draft', schema: {
  type: 'object', additionalProperties: false,
  required: ['skip', 'kind', 'title', 'question', 'answer', 'audience', 'sections'],
  properties: {
    skip: { type: 'boolean' }, kind: { type: 'string', enum: ['application', 'change', 'report'] },
    title: { type: 'string' }, question: { type: 'string' }, answer: { type: 'string' }, audience: { type: 'string' },
    sections: { type: 'array', minItems: 0, maxItems: 6, items: { type: 'object', additionalProperties: false,
      required: ['heading', 'paragraphs', 'quoteIndex', 'caseIndex'], properties: {
        heading: { type: 'string' }, paragraphs: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' } },
        quoteIndex: { type: 'integer' },
        caseIndex: { type: 'integer', enum: caseIndexes },
      } } },
  },
} });

// 초안과 재작성에서 동일한 기준을 사용합니다.
export const draftRules = `먼저 기사 종류를 구분하세요: application=현재 신청 안내, change=제도 변경, report=행사·사례 소개.
${yearGuide}
국민심사단 비율을 지난해와 올해로 비교해야 하면 해당 문단에 원문 발표 연도를 기준으로 한 비교임을 명시하세요.
오늘·어제·내일은 발표 시점 기준으로 설명하세요. 시스템 구축이나 동의가 필요한 기능은 해당 조건을 함께 쓰고 현재 이용 가능한 것처럼 단정하지 마세요.
제목·답변·모든 문단을 원문과 비교해 50자 이상 이어지는 동일 문구는 수치·대상·조건을 유지하면서 문장 구조를 바꾸세요.
이미 끝난 행사를 모집 중인 사업으로 바꾸지 마세요. 원문에 명시된 참여자 대상 후속 지원을 일반 구직자·시민에게 확대하지 마세요.
원문의 '10월 중'을 '10월 한 달간·내내'로 늘리지 마세요. 참여자 대상이라는 안내를 '참여자만 이용 가능'이라는 배제 조건으로 바꾸지 마세요. 일반 구직자의 이용 가능 여부는 원문으로 확인되지 않으면 미확인으로 구분하세요.
기사 종류에 맞는 구체적인 제목을 80자 이내로 작성하세요. 원문의 제목을 그대로 붙이거나 일괄적으로 '조건과 준비 순서'를 덧붙이지 마세요.
핵심 답변은 80~120자, 한두 문장으로 작성하세요. 검사 상한인 180자에 맞춰 길게 쓰지 말고 자세한 숫자·직무 목록·배경은 본문에서 설명하세요. 신청형은 현재 이용 가능 여부와 대상, 변경형은 구체적 변경점과 적용 상태, 행사형은 현장에서 있었던 일과 후속 지원 범위를 첫 문장에 밝히세요.
본문은 내용에 따라 3~6개 부분으로 구성하고 전체 글은 2600자 이내로 쓰세요. 부분별 최소 분량은 없습니다. 각 부분은 1~3개 문단, 한 문단은 240자 이내이며, 질문형 제목을 모든 부분에 강제하지 않습니다.
제도 변경은 핵심 조치와 변경 전후의 차이, 적용 대상과 시행 상태를 보존하세요. 행사·사례는 진행 내용, 소개된 직무나 활동, 원문에 있는 참가 사례와 후속 지원을 보존하세요.
원문 참가 사례는 사례 목록의 번호 caseIndex로 선택하세요. 일반 부분과 신청·변경형은 caseIndex=-1이며, 행사형 사례는 한 부분에 한 사람만 선택합니다. 모든 부분에 정수 caseIndex가 필요합니다. 경력의 '넘게' 같은 범위를 유지하고 참가자가 바란 교육·인턴십 등 원문 제언도 해당 사례에 보존하세요. 필요하면 사례 부분의 문단을 둘로 나누세요.
선택한 사례 문단에는 코드가 가명 또는 익명 참여자 표시와 '원문에서 소개한' 표시를 붙입니다. 본문은 이름이나 취재 표시 대신 그 사람의 실제 경력·관심 직무·현장 경험을 설명하세요. 사례 부분의 quoteIndex는 해당 사례의 quoteIndexes에서 선택하세요. 사례 본문 문단은 190자 이내로 쓰세요. 이름·나이·가명이 명시된 사례를 빠뜨리지 마세요.
interview=true인 참여자 인터뷰는 행사형(report)으로 작성하고 각 사례 번호를 한 부분씩 사용하세요. 발언자의 경험을 다른 사람에게 옮기지 말고 발언 근거와 연결하세요. 공개 문구 어디에도 실명, 구체적인 나이, 거주 동네를 쓰지 마세요.
키피오가 직접 인터뷰한 것처럼 쓰거나 사례를 일반적 결과로 확대하지 마세요. 참가자가 바란 교육·인턴십을 기관의 확정 계획으로 바꾸지 말고 발언 주체와 희망·제안·발표 상태를 유지하세요.
신청형은 대상·지원 내용·기간·신청 방법을 원문으로 확인해야 합니다. 핵심 이용 정보를 확인할 수 없는 자료는 {"skip":true}.
행사·사례형은 행사 종료 여부와 후속 지원 대상, 일반 독자의 이용 가능 여부를 구분하세요. 단순 행사 홍보만 있고 독자가 활용할 정보가 없으면 {"skip":true}.
원문에 없는 지원금·대출·서류를 '확인되지 않음' 목록으로 길게 늘어놓지 마세요.
국가적 과제·체계적 지원·로드맵 같은 배경 문구로 분량을 채우지 말고 해당 기사에서 확인할 수 있는 구체적 차이를 설명하세요.
지원금과 대출, 발표와 시행, 신청과 선정, 최고 한도와 확정 금액을 구별하세요. 원문에 없는 '현재 시행 중·시행되고 있다·시행하고 있다' 상태를 추가하지 마세요. 시행 상태를 쓰려면 주체와 시행 절을 원문 그대로 짧게 보존하세요. 다른 사업의 시행 문장으로 해당 조치의 상태를 추측하지 마세요.
원문의 예정·방침·개선안은 이미 시행 중인 혜택으로 단정하지 마세요. 별도 가입이 필요 없다는 설명을 신청·심사가 없다는 뜻으로 확대하지 마세요.
시행 예정일이 있으면 제목·핵심 답변 첫 문장과 해당 본문에 날짜와 '예정'을 함께 쓰세요. 마지막 문장의 예정 안내로 앞 문장의 '이제는 지원받을 수 있다·확대가 이루어졌다·도입했습니다·지원합니다'를 보완하지 마세요. 예정일을 확정 시행일로 바꾸지 마세요.
지원 연령 연장은 연령 제한 폐지가 아닙니다. 원문에 없는 '시행 전 세부 안내 예정' 같은 후속 공고 계획도 만들지 마세요.
원문에 없는 계정·자격·추가 서류·협력 기관·인과성 제한을 만들지 마세요. 원문의 완화된 조건을 제한 조건으로 뒤집지 마세요.
기존 지원과 개선안을 비교할 때 질환·인과성 제한을 생략하지 마세요. 원문에 중증·난치성 질환에 한한 본인부담금 50% 지원이 있으면 해당 설명 문장에 질환 조건도 함께 쓰세요. 서류·기간·기관·대상·숫자는 원문에 있는 것만. 원문 밖의 행동 제안은 '키피오의 제안'으로 구분하세요.
숫자와 단위 표기는 원문 그대로 유지하세요. 원문의 '5000만 원'을 '5천만 원'으로 바꾸는 단위 변환은 금지합니다. 숫자의 천 단위 쉼표 추가만 허용하며 한글 숫자·금액 단위로 줄여 쓰지 마세요.
각 부분에 해당 설명을 뒷받침하는 원문 근거 번호 quoteIndex를 선택하세요. 인용문을 직접 쓰거나 생략 표시를 넣지 마세요.
마지막 부분까지 heading·paragraphs·quoteIndex를 모두 포함하세요. 원문 근거를 선택할 수 없는 단정은 쓰지 마세요. 글을 작성하면 skip=false, 활용 정보가 부족하면 skip=true와 빈 sections 및 빈 설명을 반환하세요. 보류 응답에도 필수 항목은 유지하세요.`;
