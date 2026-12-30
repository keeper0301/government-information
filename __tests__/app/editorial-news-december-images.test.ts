import { expect, it } from 'vitest';
import sharp from 'sharp';
import { getEditorialNewsPhoto } from '@/lib/editorial-news-images';
import { safeNewsThumbnailUrl } from '@/lib/news-thumbnail';

// 운영에 저장된 제목을 그대로 사용해 기사 번호와 주제를 독립적으로 확인합니다.
const cases = [
  ['148978908', "[정책 바로보기] 개인정보 유출사고 잇따르는데, 개보위는?", 'dec-148978908'],
  ['148978957', "담합 조사 개시 후 1순위로 자진 신고해도 과징금 25% 내야", 'dec-148978957'],
  ['148978928', "국민성장펀드, 첨단전략산업에 34.7조 원 공급…연간 목표 초과", 'dec-148978928'],
  ['148977848', "'국민이 말하는 정책'은 계속된다…2026 대한민국 정책기자단 해단식 현장", 'dec-148977848'],
  ['148978931', "'청년 AI 첫 일자리' 지원…채용 기업에 1인당 월 최대 235만 원", 'dec-148978931'],
  ['148978941', "살던 곳에서 의료·요양·돌봄 함께…2030년까지 113만 명 지원", 'dec-148978941'],
  ['148978913', "이 대통령 \"행정·공공기관 이전, 지방 경제·산업 기반 구축에 정부 역량 총집중\"", 'dec-148978913'],
  ['148978925', "철도 투자 10년간 230.5조 원 '역대 최대'…지방 광역급행망 확충", 'dec-148978925'],
  ['148978942', "양극화 해소에 현장 목소리 반영…대통령 직속 '민생대전환위' 설치", 'dec-148978942'],
  ['148978934', "청소년쉼터 퇴소 후 지원 '1년 이상'으로 확대…보호 공백 해소", 'dec-148978934'],
  ['148977721', '새 학년 앞둔 우리 아이, 겨울방학에 함께 찾아보는 진로', 'dec-148977721'],
  ['148978926', '직장인 세부담 줄인다…소득세 과표구간 상향·식대 비과세 확대', 'dec-148978926'],
  ['148978935', "정부, '휴머노이드 로봇 안전 가이드' 마련…국제표준보다 앞서", 'dec-148978935'],
  ['148978954', '재생에너지 6.8GW 전력망 접속 앞당긴다…이르면 내년', 'dec-148978954'],
  ['148978759', '[정책 바로보기] 한은 이익금 활용·지방 이전 논란…사실은?', 'dec-148978759'],
  ['148977302', "돌봄, 주거, 먹거리, 지역 소멸…한 사람의 노력만으로 풀기 어려워요", 'dec-148977302'],
  ['148978634', "'2027 코리아그랜드세일' 개막…숙박·쇼핑 등 할인권 35만 장 제공", 'dec-148978634'],
  ['148978638', "이 대통령 \"장병 생명·안전 지키는 것, 국가의 가장 중요한 책무\"", 'dec-148978638'],
  ['148978647', "내년 AI 신약 등 미래 바이오기술 선점에 8736억 원 투자", 'dec-148978647'],
  ['148978652', "'안전일터 포상금' 내년 시행…고위·중대 위반 신고 500만 원", 'dec-148978652'],
  ['148978729', "외국인 관광객 누적 2115만 명…비수도권 입국 전년비 28.5% ↑", 'dec-148978729'],
  ['148978733', "대부업권, 새도약기금 참여 확대…연체채권 1조 매각 의사 표명", 'calculator'],
  ['148978735', "아동·청소년 '잊힐 권리' 법제화…부모가 올린 자녀 사진도 삭제 지원", 'privacy-padlock'],
  ['148978740', "한미 외교장관, '철통같은 한미동맹' 재확인…내년 1월 후속 협의", 'dec-148978740'],
  ['148978746', "\"성탄절 안전하게\"…명동 인파 대비 현장 안전관리 총력", 'dec-148978746'],
  ['148978749', "내년 7월부터 철도작업 전 과정 실시간 공유…반복 사고 막는다", 'dec-148978749'],
  ['148978753', "부탄 판매부과금 면제, 내년 2월까지 연장…\"물가부담 완화\"", 'dec-148978753'],
  ['148978756', "이 대통령 \"공공기관 지방 이전, 국토 대전환 뒷받침하는 핵심 정책\"", 'dec-148978756'],
  ['148978760', "서귀포 우박 피해 납세자, 국세 신고·납부기한 최대 2년 연장", 'dec-148978760'],
  ['148978835', "전국 국도 42.1km 29일부터 개통…팔당~와부 등 상습 정체 해소", 'dec-148978835'],
  ['148978839', "온라인 쇼핑몰 구매취소·회원탈퇴 방해 행위 판단기준 구체화", 'shopping-card'],
  ['148978841', "내년부터 공동주택 종이팩 분리 배출…헹구고 바로 배출하면 끝!", 'dec-148978841'],
  ['148978844', "비대면진료 본격 시행…거주지 내 의원서 초진·최대 7일분 약 처방", 'dec-148978844'],
  ['148978847', "'주가 누르기' 방지 제도 우회 차단…적용 제외요건 엄격히 설정", 'dec-148978847'],
  ['148978849', "내년 1월부터 복지용 쌀 '현미'도 선택 가능…전국 확대 시행", 'dec-148978849'],
  ['148978850', "내년 중소기업 수출바우처 3137억 원 '역대 최대'…2배 이상 확대", 'dec-148978850'],
  ['148978858', "중소조선사 경쟁력 강화…내년 선수금환급보증 1조 원 이상으로 확대", 'dec-148978858'],
];

const additional = [
  ['148977349', "딸랑딸랑, 연말을 알리는 종소리…기부로 따뜻한 크리스마스 보내요", 'dec-148977349'],
  ['148977736', "내가 본 방송이 수상작으로! '2026 방송미디어통신위원회 방송대상'", 'dec-148977736'],
  ['148978611', "'고교학점제로 몽골 문화 탐구'…특수외국어 학습 기회 넓힌다", 'dec-148978611'],
  ['148978646', "중소기업 취업 청년, 5년 간 소득세 90% 감면…연 200만 원 한도", 'calculator'],
  ['148978745', '2027학년도 대학 등록금 인상 한도 2.84%…직전 대비 0.35%p ↓', 'busan-campus'],
];

it.each([...cases, ...additional])('%s는 허가된 자료사진과 출처를 목록·상세에 제공한다', async (id, title, file) => {
  const article = { slug: 'policy-brief-' + id, title };
  const photo = getEditorialNewsPhoto(article);
  expect(photo?.url).toBe('/images/news/' + file + '.webp');
  expect(safeNewsThumbnailUrl(photo!.url)).toBe(photo!.url);
  expect(photo!.caption).toContain('자료사진');
  expect(photo!.author.trim()).toBeTruthy();
  expect(photo!.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
  expect(photo!.licenseUrl).toMatch(/^https:\/\/creativecommons\.org\/(licenses|publicdomain)\//);
  expect(getEditorialNewsPhoto({ ...article, photoPolicy: 'official-only' })).toBeNull();
  expect(getEditorialNewsPhoto({ ...article, title: '문화 공연 일정' })).toBeNull();
  expect(getEditorialNewsPhoto({ ...article, slug: 'policy-brief-000000000' })?.url).not.toBe(photo!.url);
  for (const size of ['', '-480', '-640']) {
    const meta = await sharp('public/images/news/' + file + size + '.webp').metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(size ? Number(size.slice(1)) : photo!.width);
    if (!size) expect(meta.height).toBe(photo!.height);
  }
});

it.each(['외국어 수업', '특수외국어 교육', '중국어 학습', '다국어 안내', '외국어와 영어'])('%s에 훈민정음을 붙이지 않는다', title => {
  expect(getEditorialNewsPhoto({ slug: 'other', title })?.url).not.toBe('/images/news/hangul.webp');
});

it.each(['모두의 한국어 시스템 개편', '국어 교과 과정', '새 국어사전', '한글날 행사'])('%s의 한국어 자료사진을 유지한다', title => {
  expect(getEditorialNewsPhoto({ slug: 'other', title })?.url).toBe('/images/news/hangul.webp');
});

it.each([
  ['148977349', '구세군 자선냄비로 연말 나눔'],
  ['148977736', '방미통위 방송 대상 수상작 발표'],
  ['148978611', '몽골 문화 탐구 등 특수 외국어 교육'],
  ['148978646', '소득세 감면받는 청년, 중소기업 취업 요건은'],
])('%s의 제목이 바뀌어도 핵심 주제를 확인한다', (id, title) => {
  const file = additional.find(item => item[0] === id)![2];
  expect(getEditorialNewsPhoto({ slug: 'policy-brief-' + id, title })?.url).toBe('/images/news/' + file + '.webp');
});

it('37개 기사에 서로 다른 자료사진과 원본 출처를 제공한다', () => {
  const urls = cases.map(([id, title]) => getEditorialNewsPhoto({ slug: 'policy-brief-' + id, title })?.url);
  expect(cases).toHaveLength(37);
  expect(new Set(urls).size).toBe(cases.length);
  expect(new Set(cases.map(([id, title]) => getEditorialNewsPhoto({ slug: 'policy-brief-' + id, title })?.sourceUrl)).size).toBe(cases.length);
});
it.each([
  ['148978908', '개인정보 활용 동의'],
  ['148978957', '담합 예방 교육'],
  ['148978928', '국민성장펀드 가입 방법'],
  ['148977848', '정책기자단 신규 모집'],
  ['148978931', '청년 일자리 상담'],
  ['148978941', '방과후 돌봄 확대'],
  ['148978913', '공공기관 채용'],
  ['148978925', '철도 안전 점검'],
  ['148978913', '이전 정부의 공공기관 채용 현황'],
  ['148978931', '청년 FAIR 채용 박람회'],
  ['148978942', '민생 지원금 신청 안내'], ['148978934', '청소년 학습 지원 확대'],
  ['148977721', '진로 변경을 원하는 직장인'], ['148978926', '사업자 소득세 신고 기간'],
])('%s는 비슷한 단어만으로 사진을 배정하지 않는다', (id, title) => {
  expect(getEditorialNewsPhoto({ slug: 'policy-brief-' + id, title })).toBeNull();
});
it('대학 등록금 인상 한도 자료사진은 특정 대학의 인상을 뜻하지 않는다', () => {
  const photo = (title: string) => getEditorialNewsPhoto({ slug: 'policy-brief-148978745', title });
  const selected = photo('등록금 인상률 상한, 대학과 대학원은 어떻게 정하나');
  expect(selected?.caption).toContain('실제 인상');
  expect(selected?.author).toBe('Hansol Jeong');
  expect(photo('대학 신입생 지원 사업')).toBeNull();
  expect(photo('초등학교 등록금 인상 한도')).toBeNull();
  expect(photo('유치원 등록금 인상 한도')).toBeNull();
});

it.each([
  ['148978908', '유출 사고로 본 개인 정보 보호 대책'],
  ['148978957', '과징금 감면 기준 달라지는 담합 신고'],
  ['148978928', '첨단 산업 지원하는 국민성장펀드'],
  ['148977848', '해단식으로 돌아본 정책 기자단'],
  ['148978931', '인공지능 분야 청년 채용 지원'],
  ['148978941', '돌봄과 요양 서비스 연계'],
  ['148978913', '지방 이전 추진하는 공공기관'],
  ['148978925', '광역급행망 늘리는 철도 투자'],
  ['148978749', '작업 전 과정 공유하는 철도 안전 대책'],
  ['148978942', '민생 대전환 위원회 출범과 현장 의견 수렴'],
  ['148978934', '퇴소 청소년 지원 기간 늘리는 청소년 쉼터'],
  ['148977721', '주니어커리어넷으로 알아보는 자녀 진로'],
  ['148978926', '식대 비과세 확대와 근로소득세 과세표준 조정'],
  ['148978935', '안전 지침을 마련한 휴머노이드 로봇'],
  ['148978954', '전력망 연결 앞당기는 재생 에너지 설비'],
  ['148978759', '한국은행 이익금 활용 방안 해설'],
  ['148978760', '우박 피해로 서귀포 납세자 신고 기한 연장'],
  ['148978835', '29일 개통하는 전국 국도 42.1km'],
  ['148978841', '분리배출 방법이 달라지는 종이팩'],
  ['148978839', '회원 탈퇴 방해하는 온라인 쇼핑몰 규제'],
])('제목 어순이 바뀌어도 %s 원문의 주제가 유지되면 연결한다', (id, title) => {
  const file = cases.find(row => row[0] === id)![2];
  expect(getEditorialNewsPhoto({ slug: 'policy-brief-' + id, title })?.url).toBe('/images/news/' + file + '.webp');
});
