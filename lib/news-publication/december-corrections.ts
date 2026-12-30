import { getNewsSnapshot } from '@/lib/editorial-news';
import type { EditorialNews } from '@/lib/editorial-news-data';

type Correction = Pick<EditorialNews, 'title' | 'answer' | 'classification' | 'sections'> & {
  original: string; summary: string;
};

const corrections: Record<string, Correction> = {
  'policy-brief-148976913': {
    original: '1775b933ce5fca4e10b43ac55aba6362b8e36d50badb2c322a1047bf72dd3941',
    title: '더현대 서울에서 본 K-CRAFT, 그릇부터 조명까지 전승공예품 70여 종',
    answer: '국가유산청과 국가유산진흥원이 더현대 서울에서 생활 속 전승공예품을 소개했습니다. 쓰임에 따라 채움·꾸밈·쉼으로 나눈 전시에서 전통 기술과 현대 디자인을 어떻게 접목했는지 살펴봤습니다.',
    classification: { benefits: ['문화'], regions: ['seoul'], regionEvidence: '더현대 서울' },
    summary: '행사 소개 오탈자를 고치고 취재 당시의 전시 내용으로 정리했습니다.',
    sections: [
      { heading: '식탁과 수납을 위한 채움', paragraphs: [
        '채움 공간에서는 음식을 담는 그릇과 물건을 보관하는 함을 소개했습니다. 진열장을 장식하는 작품보다 매일 꺼내 쓰는 생활용품에서 장인의 기술을 찾아볼 수 있었습니다.'] },
      { heading: '몸을 꾸미거나 집에서 쉴 때 쓰는 공예품', paragraphs: [
        '꾸밈 공간에는 장신구와 섬유 제품이 놓였습니다. 쉼 공간에는 차를 마실 때 쓰는 다기와 조명, 의자와 담요를 함께 배치해 집에서 공예품을 활용하는 모습을 보여줬습니다.'] },
      { heading: '전승자와 디자이너가 함께 만든 제품', paragraphs: [
        '전시한 70여 종 중에는 국가유산청의 전승공예품 디자인 협업 지원 사업으로 개발한 상품도 있었습니다. 국가무형유산 전승자와 현대 디자이너가 전통 기술을 일상용품에 적용하는 사업입니다.'] },
    ],
  },
  'policy-brief-148978503': {
    original: '843246eee502a866f08e097a999490acf62ed04096a7255d94c9c2aa1563c08d',
    title: '모두의 한국어 직접 가입 가능…기존 회원은 2027년 3월 말까지 계정 전환',
    answer: '2026년 12월 14일 인증 방식이 바뀌었습니다. 신규 회원은 에듀넷을 거치지 않고 가입할 수 있습니다. 12월 13일 이전 가입자가 학습 이력을 유지하려면 2027년 3월 31일까지 계정을 전환해야 합니다.',
    classification: { benefits: ['교육'], regions: ['unclassified'] },
    summary: '기존 회원의 전환 기한과 학부모의 자녀 연결 절차를 구분했습니다.',
    sections: [
      { heading: '새로 가입하는 경우', paragraphs: [
        '모두의 한국어(korean.edunet.net)에서 바로 가입할 수 있습니다. 해외 거주 학습자와 국내에서 본인 인증이 어려운 외국인 학부모도 이메일로 본인을 확인할 수 있습니다. 126개 언어로 번역을 지원합니다.'] },
      { heading: '자녀의 학습 이력을 보려면', paragraphs: [
        '학부모 회원으로 가입한 뒤 담임교사에게 자녀 연결을 신청하세요. 교사가 승인하면 자녀의 한국어 수준과 학습 시간, 참여율과 과제 제출률을 확인할 수 있습니다.'] },
      { heading: '2027년 추가 예정인 기능', paragraphs: [
        '교육부는 학부모가 과제를 내고 관리하는 기능을 추가할 계획입니다. 휴대전화용 웹 화면 개발과 중학생용 학습 자료 확충도 2027년 계획에 포함됐습니다.'] },
    ],
  },
  'policy-brief-148977957': {
    original: 'd9a9984c89be69d6471342f0a4514e6d26b833ec6361ec121b710d2dde14bfc0',
    title: '방한객 2000만 명 돌파…경복궁 한복 체험과 명동의 겨울 풍경',
    answer: '정책기자단은 11월 말 경복궁과 12월 중순 명동을 찾았습니다. 고궁에서는 한복과 수문장 교대식이, 명동에서는 연말 조명과 길거리 음식이 관광객의 발길을 끌었습니다.',
    classification: { benefits: ['문화'], regions: ['seoul'] },
    summary: '취재 시점과 방문 장소를 구분하고 원문에서 확인되지 않는 개막일을 뺐습니다.',
    sections: [
      { heading: '경복궁에서 한복을 고른 관광객들', paragraphs: [
        '경복궁 인근 대여점에서는 외국인 방문객들이 저고리와 치마에 맞춰 댕기와 비녀를 골랐습니다. 취재 당일 오후 2시 흥례문 앞에서 취타대 연주와 함께 수문장 교대식이 시작되자 광장으로 사람들이 모였습니다.'] },
      { heading: '명동에서 만난 가족 여행객들', paragraphs: [
        '명동 대형 크리스마스트리 앞에서는 일본인 가족이 야경을 배경으로 사진을 찍었습니다. 프랑스에서 온 가족은 고궁과는 또 다른 명동의 매력으로 아이와 함께 즐길 수 있는 길거리 음식을 꼽았습니다.'] },
      { heading: '할인 행사 전의 현장 분위기', paragraphs: [
        '취재 당시 코리아그랜드세일을 앞두고 쇼핑과 문화 행사를 여행 일정에 넣은 관광객도 있었습니다. 기사 속 인터뷰는 행사를 기다리던 방문객의 계획을 담고 있습니다.'] },
    ],
  },
  'policy-brief-148978205': {
    original: 'f55c25aaeed2ec58351054d633ddf1d5847374404ed47d0d40c0e85d42f042e9',
    title: '수도권 주택연금과 전월세 안심신탁 연계, 2027년 1월 1일부터 신청',
    answer: '수도권 담보주택을 안심신탁으로 임대하고 비수도권으로 이주할 때 한국주택금융공사의 승인을 받으면 주택연금과 임대수익을 함께 받을 수 있습니다. 2027년 1월 1일은 신청을 받기 시작하는 날입니다.',
    classification: { benefits: ['주거', '금융'], regions: ['seoul', 'incheon', 'gyeonggi'], regionEvidence: '담보주택은 수도권(서울·인천·경기)에 있어야 하며' },
    summary: '신청 시작일과 지급 시점을 구분하고 실거주 조건과 계약 순서를 보완했습니다.',
    sections: [
      { heading: '거주 기간과 이주 조건은 다릅니다', paragraphs: [
        '서울·인천·경기 담보주택에 가입자나 배우자 중 한 사람이 2년 이상 실제로 거주해야 합니다. 연금 가입 전에 살았던 기간도 포함합니다.',
        '부부 모두 비수도권으로 이주하는 것이 원칙입니다. 한 사람이 질병 치료나 자녀 봉양 등의 실거주 예외에 해당하면 다른 한 사람만 이주해도 됩니다.'] },
      { heading: '주택연금 가입이 먼저입니다', paragraphs: [
        '기존 가입자와 신규 가입자 모두 참여할 수 있습니다. 안심신탁 임대차계약을 먼저 맺었다면 계약이 끝난 뒤에야 주택연금에 가입할 수 있습니다.',
        '저당권 방식으로 가입해야 합니다. 신탁 방식 가입자는 기존 연금 지급액을 유지하면서 저당권 방식으로 바꾼 뒤 참여할 수 있습니다.'] },
      { heading: '신청에서 계약까지', paragraphs: [
        '전국 주택도시보증공사 지사나 안심전세포털(khug.or.kr/jeonse)에서 신청합니다. 주민등록초본 등으로 거주 사실을, 임대차계약서 등으로 이주 계획을 확인합니다.',
        '주택도시보증공사가 한국주택금융공사에 참여 가능 여부를 조회한 뒤 임차인 연결과 계약 체결을 돕습니다. 실제 이주 여부는 전입 내역 등으로 나중에 확인할 예정입니다.'] },
    ],
  },
  'policy-brief-148978010': {
    original: '6fb3b05f7f9167ff1bb72dee762d3e670bc1c58319f2145f10e69ac359c051aa',
    title: '소형주택 공급 비중이 높은 정비사업, 공원·녹지 기준 완화안 입법예고',
    answer: '국토교통부는 1000세대 이상 정비사업에서 전용면적 60㎡ 이하 주택이 전체의 3분의 2 이상이면 세대당 공원·녹지 기준을 3㎡에서 2㎡로 낮추는 안을 내놨습니다. 입법예고 기간은 2026년 12월 16일부터 2027년 1월 25일까지입니다.',
    classification: { benefits: ['주거'], regions: ['unclassified'] },
    summary: '입법예고 단계임을 밝히고 완화 대상에서 제외되는 사업장을 명시했습니다.',
    sections: [
      { heading: '세대수 조건을 충족해도 빠지는 사업장', paragraphs: [
        '개정안은 2026년 8월 13일 이전에 사업시행계획인가를 받았거나 그 전에 인가를 신청해 절차가 진행 중인 사업장을 제외합니다.',
        '완화 기간은 시행일부터 5년입니다. 이 기간에 정비계획을 주민공람·공고한 사업장은 5년이 지나도 완화 기준을 적용받도록 제안했습니다.'] },
      { heading: '방재시설과 조합설립 절차', paragraphs: [
        '방재시설을 정비기반시설에 포함해 새로 설치하는 기반시설 비용 범위에서 무상으로 넘겨받도록 하는 내용도 있습니다. 추진위원회가 조합설립 동의 철회 방법 등을 등기로 알리는 기한은 인가 신청일 60일 전에서 30일 전으로 바꾸는 안입니다.'] },
      { heading: '재개발 임대주택의 남은 물량', paragraphs: [
        '기존 자격자에게 먼저 공급한 뒤 남은 물량이 있을 때만 대상이 넓어집니다. 공람·공고일 3개월 전인 날 이후부터 해당 구역에 거주한 세입자에게 거주 기간이 긴 순으로 공급할 수 있도록 하는 안입니다.'] },
    ],
  },
};

// 2026년 공식 발표와 대조한 다섯 원본만 교정합니다. 출처의 제목과 발행 시각은 바꾸지 않습니다.
const yearOriginals = new Map([
  ['policy-brief-148977311', '0bbaa135cbee98c35ed940fe67cc9379639b626fb82b5e16387424e74f714143'],
  ['policy-brief-148977736', 'e9d0f5d07e062dddcf944004b0edf261ca9b037a1c0f5a08a4dda07249d86d2b'],
  ['policy-brief-148978740', '27856a1fc8c4476a0a3380b29206db2bec2d003180f76178da7dce263ca61409'],
  ['policy-brief-148978849', 'c5cba16407c7707e38f30e5d1497aa8187d4c2e725d78f549548ec6302dd823f'],
  ['policy-brief-148978943', '399e700641c9c9187228510211bc31c44bb4fe9ec2420f52cbe735f5f2d35d40'],
]);

function correctYears(article: EditorialNews): EditorialNews {
  const dated = (text: string) => text.replaceAll('내년', '2027년').replaceAll('올해', '2026년').replaceAll('지난해', '2025년');
  const previous = article.editorialCorrection;
  const summary = '발표 시점에 맞춰 연도를 명시했습니다.';
  return {
    ...article, title: dated(article.title), question: dated(article.question), answer: dated(article.answer),
    sections: article.sections.map(section => ({
      ...section, heading: dated(section.heading), paragraphs: section.paragraphs.map(dated),
    })),
    updatedAt: '2026-12-30',
    editorialCorrection: {
      correctedAt: '2026-12-30',
      summary: previous ? summary + ' ' + previous.correctedAt + ' 교정 내용: ' + dated(previous.summary) : summary,
    },
  };
}

export function decemberCopy(article: EditorialNews): EditorialNews | null {
  if (!article.automaticPublication) return null;
  const originalYearCopy = yearOriginals.get(article.slug);
  if (originalYearCopy) return getNewsSnapshot(article) === originalYearCopy ? correctYears(article) : null;
  if (article.slug === 'policy-brief-148978759') {
    // 원문 확인 당시의 기사에만 적용하고 나머지 두 주제와 출처는 보존합니다.
    if (getNewsSnapshot(article) !== '0acfef2a229f4e096127903cad540fcec1106f4f7bba6301994aa5751b92d08f') return null;
    return {
      ...article,
      answer: '한국은행 이익금 검토와 지방 이전은 무관하다는 게 정부 설명입니다. 삼성역 보강 공법은 확정됐고, 주정차 과태료 모바일 고지는 지방정부에 권고한 단계입니다. 비대면진료는 12월 24일 발표에 따르면 이날 본격 시행됐습니다.',
      sections: [
        ...article.sections.slice(0, 2),
        { heading: '주정차 과태료 모바일 고지는 언제 가능한가요?', paragraphs: [
          '국민권익위원회는 지방정부에 주정차 위반 과태료를 휴대전화로 알리도록 권고했습니다. 사전 통지와 부과·독촉 고지에 적용할 계획입니다.',
          '해당 지방정부가 시스템을 구축한 뒤 알림톡에서 전자송달에 동의하면 고지서를 열람하고 과태료를 납부할 수 있습니다. 모바일 고지서를 열어보지 않으면 종이 고지서를 보내도록 했습니다.',
        ] },
        { heading: '비대면진료 이용 조건과 초진 시 제한', paragraphs: [
          '2026년 12월 24일 정부 발표에 따르면 비대면진료는 이날 본격 시행됐습니다. 최근 6개월 안에 같은 의료기관에서 같은 증상으로 대면진료를 받은 경우에는 지역과 처방 일수에 별도 제한이 없습니다.',
          '초진은 원칙적으로 주소지와 같은 시·도에서 받아야 하며 처방은 최대 7일분입니다. 비대면진료는 의원급 중심이며 병원급은 일정 요건을 충족해야 합니다. 참여 의료기관의 전화나 누리집, 중개 앱으로 신청할 수 있습니다.',
        ] },
      ],
      updatedAt: '2026-12-30',
      editorialCorrection: { correctedAt: '2026-12-30', summary: '모바일 고지 권고와 실제 이용 조건을 구분하고 비대면진료 시행일을 공식 발표일 기준으로 명시했습니다.' },
    };
  }
  if (!Object.hasOwn(corrections, article.slug)) return null;
  const { original, summary, ...copy } = corrections[article.slug];
  if (getNewsSnapshot(article) !== original) return null;
  return { ...article, ...copy, updatedAt: '2026-12-28',
    editorialCorrection: { correctedAt: '2026-12-28', summary } };
}
