import type { NewsDraft } from './validation';
import { REPORTER_EXPERIENCE_GUIDANCE } from './reporter-experience';
import { NUMBER_NOTATION_GUIDANCE } from './count-notation';

// 분량 대신 기사별 실제 정보와 원문의 핵심 누락을 별도 판정합니다.
const insufficient = '기사 고유의 구체적인 정보가 부족해 보류했습니다.';
const awardGuide = '시상식 기사는 심사 방식과 수상작 해설을 서로 다른 부분으로 쓰세요. 원문에 국민심사단의 전년·올해 비율이 명시되면 다른 심사 주체와 문단을 나누고 ‘국민심사단 반영 비율은 지난해 …%에서 올해 …%’처럼 두 수치를 모두 쓰세요. 심사단의 역할을 설명하고, 수상작의 소재와 특징을 구체적으로 짚으세요. 단순 명단이나 장소 나열로 채우지 마세요.';

// 자동으로 판정을 바꾸지 않고 근거가 있는 시상 기사에만 재작성 기회를 줍니다.
export function awardRewrite(issue: string, title: string, body: string) {
  return issue === insufficient && /방송대상|시상식/u.test(title) && /심사/u.test(body) && /수상/u.test(body)
    ? awardGuide : null;
}

// 목차나 띄어쓰기만 바꿔 같은 본문으로 검수 결과를 다시 뽑는 일을 막습니다.
export function awardRewriteIssue(previous: { rewrite: NewsDraft; reason: string } | undefined, current: NewsDraft) {
  if (previous?.reason !== awardGuide) return null;
  const prose = (draft: NewsDraft) => draft.sections.flatMap(section => section.paragraphs)
    .join('').replace(/[\s\p{P}]/gu, '');
  return prose(previous.rewrite) === prose(current) ? '시상식 재작성 후에도 본문이 그대로여서 보류했습니다.' : null;
}

export const CONTENT_GENERATION_GUIDANCE = `내용 충실도 작성 기준:
${awardGuide}
연말정산에서는 월세액 한도와 세액공제율을 구분하고 청약저축 납입 한도와 공제율, 배우자 요건을 구분하세요. 청약저축 이름과 연간 납입 한도, 공제율은 한 문장에 함께 쓰세요. 무주택 기간은 원문 시작일과 종료일을 유지하고 ‘1년 내내’로 줄이지 마세요. 연령의 이상·이하와 미만·초과를 바꾸지 마세요.
${NUMBER_NOTATION_GUIDANCE}
${REPORTER_EXPERIENCE_GUIDANCE}
개막식·시상·공연·참여 예고는 개최했다·열렸다·수여되었다·참여했다로 바꾸지 마세요. 행사 주간의 시작과 개막식 날짜를 구분하고 원문의 예정 표현을 유지하세요.
확대 여부를 검토한다는 원문은 확대 전망·예상으로 바꾸지 마세요. 협약을 체결한다는 예고는 날짜가 지났어도 완료 사실로 추정하지 마세요. 제목의 축약 표현보다 원문 본문의 상태를 우선하고 발표 당시의 예정임을 표시하세요.
본문의 절반 이상, 최소 두 부분은 이 기사에서만 알 수 있는 서로 다른 구체적 정보를 설명하세요. 같은 종료·예정 안내나 '공식 공고를 확인하세요'를 여러 부분으로 늘리지 마세요.
채무 상담과 채무조정은 별개입니다. 원문이 정한 연체 기간을 다른 절차의 요건으로 옮기지 마세요. 통합 조정을 설명할 때 단독 연체 제외 등 원문의 제한을 함께 쓰세요.
신청형은 대상별 조건과 지원 내용, 실제 접수 경로·일정 중 원문에 있는 정보를 연결하고 신청·심사·선정의 차이를 설명하세요.
변경형은 무엇이 어떻게 바뀌는지, 대상별 차이·계산 또는 차감 항목·시행 예정 상태 중 원문에 있는 핵심을 보존하세요.
문화·여행·행사형은 실제 공연·전시·체험·방문지의 내용과 이용 판단에 필요한 차이를 설명하세요. 취업 사례가 없는 기사에 경력·직무 비교를 강제하지 마세요. 종료 행사도 무엇이 열렸는지를 먼저 설명하고 종료 안내만 반복하지 마세요.
공식 문의처·이용 경로가 있으면 독자가 무엇을 문의할 수 있는지 연결하세요. 원문에 없는 요금·서류·자격·일정은 만들지 마세요. 시설 조성 계획과 현재 이용 가능한 시설을 구분하세요.
일반 조언을 제거해도 독자가 배울 내용이 남아야 합니다. 원문이 빈약해 이를 충족할 수 없으면 skip=true로 보류하세요.`;

export const CONTENT_REVIEW_GUIDANCE = `내용 충실도는 contentDepth로 별도 검사합니다. 원문 전체를 먼저 읽고 독자 판단에 중요한 누락 사실을 missingFacts에 적으세요. 없을 때만 빈 배열입니다. 원문에 없는 항목은 요구하지 마세요.
${REPORTER_EXPERIENCE_GUIDANCE} 이를 어기면 사실 확인과 본문 충실도 모두 불합격입니다.
모든 행사·시상·공연 문장의 예정과 완료를 따로 확인하세요. 첫 답변에 일정이 맞아도 본문의 열렸다·수여되었다·참여했다가 원문 예고를 완료로 바꾸면 불합격입니다. 음식인 밤을 야간 관광으로 바꾼 제목처럼 주제의 뜻이 달라져도 불합격입니다.
검토·예정·완료를 문장별로 대조하세요. '확대 여부 검토'를 '더 많은 대상에게 확대될 전망'으로 바꾸거나 체결 예고를 '체결했다'로 바꾸면 불합격입니다. 발표일 이후라는 이유나 다른 문장의 예정 표시로 해당 단정을 허용하지 마세요.
sections는 본문 번호를 키로 하는 객체입니다. "0", "1" 등 각 지정 칸에 해당 sectionIndex(0부터)의 판정을 정확히 한 번 기록하세요. 각 부분 안에서 0부터 세는 실제 본문 paragraphIndex(다른 검사 excerptIndex와 다름)와 15~240자의 구체적 reason을 제시하세요. 판정 예시를 복사하지 마세요.
role=specific은 이 기사에 고유한 조건·차이·절차·공연·체험·사례 등의 설명입니다. role=context는 필요한 주의·시점·배경, role=generic은 일반 문의 조언·같은 설명 반복·정보 없는 분량 채우기입니다. '구체적입니다' 같은 평가 대신 실제 전달 정보를 reason에 쓰세요.
시상식은 심사단의 역할과 평가 반영 방식의 변화를 근거로 설명한 부분과 수상작 자체의 특징을 설명한 부분을 독립적으로 평가하세요. 각각 구체적인 근거가 있으면 specific, 장소·일정·인원 나열은 context입니다.
형식 예시의 role과 첫 문단 번호는 기본값이 아닙니다. 각 부분의 모든 문단을 읽고 가장 구체적인 문단을 고르세요. 상담과 신청 경로의 차이, 대상별 자격·예외, 변경 전후 기준을 원문에 맞게 설명했다면 specific입니다. 기관 소개나 숫자 나열만으로는 부족합니다.
연체 기간이 어떤 절차에 적용되는지, 단독 신청 제외 등 제한이 빠졌는지 대조하세요. 다른 절차로 옮긴 조건은 사실 오류이며 중요한 제한 누락은 missingFacts에 기록하세요.
다른 부분의 설명과 표현만 다르면 specific으로 세지 마세요. 최소 두 부분 및 본문의 절반 이상이 서로 다른 specific이어야 합니다. generic 부분 또는 중요한 누락 사실이 하나라도 있으면 보류합니다. 합격 표시로 누락·반복을 덮지 마세요.`;

export function contentDepthSchema(draft: Pick<NewsDraft, 'sections'>) {
  return { type: 'object', additionalProperties: false, required: ['missingFacts', 'sections'], properties: {
    missingFacts: { type: 'array', items: { type: 'string' } },
    sections: { type: 'object', additionalProperties: false,
      required: draft.sections.map((_, index) => String(index)),
      properties: Object.fromEntries(draft.sections.map((section, sectionIndex) => [String(sectionIndex), {
        type: 'object', additionalProperties: false, required: ['sectionIndex', 'paragraphIndex', 'role', 'reason'],
        properties: { sectionIndex: { type: 'integer', enum: [sectionIndex] },
          paragraphIndex: { type: 'integer', enum: section.paragraphs.map((_, index) => index) },
          role: { type: 'string', enum: ['specific', 'context', 'generic'] }, reason: { type: 'string' } },
      }])) },
  } };
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export function contentDepthIssue(value: unknown, draft: NewsDraft): string | null {
  if (!record(value) || !Array.isArray(value.missingFacts) || !record(value.sections))
    return '내용 충실도 검사 결과가 누락됐습니다.';
  if (value.missingFacts.length) return '원문의 중요한 내용이 누락되어 보류했습니다.';
  if (Object.keys(value.sections).length !== draft.sections.length) return '본문별 내용 충실도 검사 개수가 맞지 않습니다.';
  const seen = new Set<number>(), specificParagraphs = new Set<string>();
  for (const [key, check] of Object.entries(value.sections)) {
    if (!record(check) || !Number.isInteger(check.sectionIndex) || !Number.isInteger(check.paragraphIndex))
      return '내용 충실도 근거 위치가 잘못됐습니다.';
    const sectionIndex = check.sectionIndex as number, paragraphIndex = check.paragraphIndex as number;
    const paragraph = draft.sections[sectionIndex]?.paragraphs[paragraphIndex];
    if (key !== String(sectionIndex) || seen.has(sectionIndex) || !paragraph) return '내용 충실도 근거가 중복되거나 본문에 없습니다.';
    seen.add(sectionIndex);
    if (!['specific', 'context', 'generic'].includes(check.role as string) || typeof check.reason !== 'string'
      || check.reason.trim().length < 15 || check.reason.length > 240) return '내용 충실도 판정이나 이유가 부족합니다.';
    if (check.role === 'generic') return '일반 조언이나 반복 설명으로 채운 본문이 있어 보류했습니다.';
    if (check.role === 'specific') specificParagraphs.add(paragraph.replace(/\s+/g, ' ').trim());
  }
  return specificParagraphs.size >= Math.max(2, Math.ceil(draft.sections.length / 2))
    ? null : insufficient;
}
// 전년·올해 수치가 원문에 함께 있는 방송 시상 기사만 검사합니다.
export function awardRatioIssue(title: string, body: string, draft: { sections: { paragraphs: string[] }[] }) {
  if (!/방송대상|시상식/u.test(title)) return null;
  const sentences = body.split(/[.!?。]/u).filter(p => /국민\s*심사단/u.test(p) && !/전문가|심사위원/u.test(p));
  const comparisons = [...sentences.join('.').matchAll(/평가[^.!?]{0,25}반영\s*(?:비율|비중)[^.!?]{0,12}(?:지난해|전년)\s*(\d+)%에서\s*올해\s*(\d+)%/gu)];
  if (comparisons.length !== 1) return null;
  const [, last, current] = comparisons[0];
  const correct = draft.sections.some(section => section.paragraphs.some(p => {
    if (!/국민\s*심사단/u.test(p) || !/비중|비율|반영/u.test(p) || /전문가|심사위원/u.test(p)) return false;
    const values = [...p.matchAll(/(지난해|전년|올해)(?:에는|은|는|의)?\s*(\d+)\s*%/gu)];
    return values.length === 2 && values.filter(m => m[1] === '올해').length === 1
      && values.every(m => m[2] === (m[1] === '올해' ? current : last));
  }));
  return correct ? null : '국민심사단 평가 반영 비율을 다른 심사 주체와 나누고, 전년과 올해 두 수치를 같은 문단에 명시하세요.';
}
