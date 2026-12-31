import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { getEditorialNewsPhoto } from '@/lib/editorial-news-images';
import { safeNewsThumbnailUrl } from '@/lib/news-thumbnail';

const cases = [
  ['148978843', '내년 내일배움카드 AI 직업훈련 대폭 확대…비수도권 지원 강화', 'training-lab'],
  ['148978853', '공무원 시험 전원 금속탐지…AI 적발시 최대 10년 응시제한', 'exam-hall'],
  ['148977310', "'국민취업지원제도'와 함께라면 든든한 취업 준비가 가능해요!", 'job-search'],
  ['148977837', "'빚', 혼자 고민하지 마세요…'1375'로 전화하면 '빛'을 드려요", 'debt-headset'],
  ['148978737', '피치, 한국 신용 등급 유지', 'yeouido-finance'],
  ['148978630', '3개월 이상 빈 공적임대, 소득·자산 상관없이 무주택자도 입주 가능', 'housing-apartments'],
  ['148977958', '전국 26곳으로 넓어진 노동자 건강 안전망, 김포 현장에서 확인한 희망', 'blood-pressure'],
  ['148977959', '김포체력인증센터, 첨단 장비와 맞춤 처방으로 주민 건강 챙겨', 'hand-dynamometer'],
  ['148977311', "'우리 삶의 기록, 미래의 유산으로'展에서 만난 예비문화유산", 'palace-museum'],
  ['148977850', "생활공간에서 받는 의료서비스 전국 최초 의료집중형 장애인거주시설 '로뎀'", 'blood-pressure'],
  ['148974407', '창덕궁 성정각에서 만나는 왕세자의 하루', 'seongjeonggak'],
  ['148974379', "전통공예품을 우리 집에! 'K-CRAFT, 일상이 되다'", 'korean-pottery'],
  ['148974473', "에스토니아의 신부 마이, '고결' 제1호 부부 됐다!", 'traditional-wedding'],
  ['148974454', '양육비 선지급제 소득기준 폐지', 'calculator'],
  ['148974391', "새싹을 지켜나가는 따스한 연결고리 '새싹지킴이병원'", 'child-blocks'],
  ['148979053', '정부, 내년 GPU 3만 3000장 배분…산·학·연·정부 AI 사업 지원', 'gpu-server'],
];

describe('사진 부족으로 보류된 기사', () => {
  it.each([
    ['148979053', '그래픽 처리장치 배분 계획', 'Qdrddr', 'licenses/by-sa/4.0', 'AI 교육 지원'],
    ['148978843', '국민내일배움카드 인공지능 훈련', 'ManoBV16', 'publicdomain/zero/1.0', '내일배움카드 발급 방법'],
    ['148978853', '국가공무원 채용시험 부정행위 방지', 'Snooze123', 'licenses/by-sa/4.0', '공무원 시험 일정'],
  ])('%s는 원문 번호와 주제가 맞아야 하고 실제 현장으로 설명하지 않는다', (id, title, author, license, other) => {
    const article = { slug: 'policy-brief-' + id, title };
    const photo = getEditorialNewsPhoto(article);
    expect(photo?.author).toBe(author);
    expect(photo?.sourceUrl).toContain('commons.wikimedia.org/wiki/File:');
    expect(photo?.licenseUrl).toBe('https://creativecommons.org/' + license + '/deed.ko');
    expect(photo?.caption).toContain('실제');
    expect(getEditorialNewsPhoto({ ...article, photoPolicy: 'official-only' })).toBeNull();
    expect(getEditorialNewsPhoto({ ...article, title: other })).toBeNull();
    expect(getEditorialNewsPhoto({ ...article, slug: 'other' })).toBeNull();
  });
  it.each(['전통 장인이 빚어낸 도자기', '1375년의 기록'])('채무와 무관한 제목을 구분한다: %s', title => {
    const photo = getEditorialNewsPhoto({ slug: 'policy-brief-148977837', title });
    expect(photo).toBeNull();
  });
  it.each([
    ['148977310', '국민 취업 지원 제도와 구직촉진수당', 'Shixart1985', 'licenses/by/2.0'],
    ['148977837', '1375 채무 상담 전화', 'Антон Пищулин', 'licenses/by-sa/4.0'],
  ])('%s의 출처를 밝히고 공식 사진 전용 조건을 지킨다', (id, title, author, license) => {
    const article = { slug: 'policy-brief-' + id, title };
    const photo = getEditorialNewsPhoto(article);
    expect(photo?.author).toBe(author);
    expect(photo?.licenseUrl).toBe('https://creativecommons.org/' + license + '/deed.ko');
    expect(photo?.sourceUrl).toContain('commons.wikimedia.org/wiki/File:');
    expect(getEditorialNewsPhoto({ ...article, photoPolicy: 'official-only' })).toBeNull();
    expect(getEditorialNewsPhoto({ ...article, title: '가을 공연 일정' })).toBeNull();
    expect(getEditorialNewsPhoto({ ...article, slug: 'other' })).toBeNull();
  });
  it.each(cases)('%s에 허가된 주제 사진과 실제 파일을 연결한다', async (id, title, file) => {
    const photo = getEditorialNewsPhoto({ slug: `policy-brief-${id}`, title });
    expect(photo?.url).toBe(`/images/news/${file}.webp`);
    expect(photo?.caption).toContain('자료사진');
    expect(safeNewsThumbnailUrl(photo!.url)).toBe(photo!.url);
    const metadata = await sharp(`public${photo!.url}`).metadata();
    expect([metadata.width, metadata.height]).toEqual([photo!.width, photo!.height]);
    for (const width of [480, 640]) {
      expect((await sharp(`public/images/news/${file}-${width}.webp`).metadata()).width).toBe(width);
    }
  });
  it('전시와 결혼식에 다른 사진을 쓰고 실제 예식과 구분한다', () => {
    const photo = getEditorialNewsPhoto({ slug: 'policy-brief-148977311', title: '예비 문화유산 사진전' });
    expect(photo?.caption).toContain('국립고궁박물관');
    expect(photo?.caption).not.toContain('결혼식');
    expect(photo?.sourceUrl).toContain('National_Palace_Museum_of_Korea');
    const wedding = getEditorialNewsPhoto({ slug: 'policy-brief-148974473', title: '고결 첫 예식' });
    expect(wedding?.caption).toContain('실제 고결 결혼식이 아닙니다');
    expect(wedding?.sourceUrl).not.toBe(photo?.sourceUrl);
  });
  it('녹지 기준과 동자동 지정, 전국 공급 계획에 다른 주택 자료사진을 쓴다', () => {
    const photos = [
      ['148978010', '소형주택 공급 시 공원·녹지 기준 완화'],
      ['148976227', '동자동 2150호 공공주택으로 바뀐다'],
      ['148974822', '2030년 공적주택 119만 호 공급 목표'],
    ].map(([id, title]) => getEditorialNewsPhoto({ slug: 'policy-brief-' + id, title }));
    expect(photos.map(p => p?.url)).toEqual([
      '/images/news/housing-park.webp', '/images/news/seoul-station.webp', '/images/news/housing-apartments.webp',
    ]);
    expect(new Set(photos.map(p => p?.sourceUrl)).size).toBe(3);
  });
  it.each([
    ['148978010', '소형주택 공급 목표'], ['148976227', '동자동 버스 노선'],
    ['148974473', '고결'], ['148974473', '고결한 결혼 문화'], ['148974473', '국립고궁박물관 결혼식과 무관한 전시'],
  ])('%s 원문 번호만 일치하면 사진을 보류한다', (id, title) => {
    expect(getEditorialNewsPhoto({ slug: 'policy-brief-' + id, title })).toBeNull();
  });
  it('혈압계의 촬영자와 사용 조건을 밝히고 실제 시설 장비와 구분한다', () => {
    const photo = getEditorialNewsPhoto({ slug: 'policy-brief-148977850', title: '로뎀의 의료 지원' });
    expect(photo?.author).toBe('Confidence24');
    expect(photo?.caption).toContain('로뎀');
    expect(photo?.sourceUrl).toContain('Aneroid_Sphygmomanometer.jpg');
    expect(photo?.licenseUrl).toContain('/by-sa/4.0/');
  });
  it('근로자 건강 자료사진에 다른 시설의 설명을 붙이지 않는다', () => {
    const photo = getEditorialNewsPhoto({ slug: 'policy-brief-148977958', title: '김포 근로자 건강센터 개소' });
    expect(photo?.caption).toContain('근로자건강센터');
    expect(photo?.caption).not.toContain('로뎀');
    expect(photo?.author).toBe('Confidence24');
  });
  it('악력계 사진의 출처와 사용 조건을 표시하고 실제 현장과 구분한다', () => {
    const photo = getEditorialNewsPhoto({ slug: 'policy-brief-148977959', title: '체력 인증 센터에서 악력 측정' });
    expect(photo?.author).toBe('Ashashyou');
    expect(photo?.sourceUrl).toContain('File:Hand_dynamometer.jpg');
    expect(photo?.licenseUrl).toContain('/publicdomain/zero/1.0/');
    expect(photo?.caption).toContain('실제 장비가 아닙니다');
  });
  it.each([
    ['148978630', '자동차 임대 조건'], ['148977958', '김포 산책길'], ['148977959', '주민 건강 상담'],
    ['148999995', '공적임대 입주'], ['148999996', '근로자건강센터'], ['148999997', '체력인증센터'],
    ['148977311','다른 지역 공예 전시'], ['148977850','로뎀 나무 이야기'],
    ['148999991','예비문화유산 사진전'], ['148999992','의료집중형 장애인거주시설 로뎀'],
  ])('기사 번호와 주제가 함께 일치해야 한다: %s', (id, title) => {
    expect(getEditorialNewsPhoto({ slug: 'policy-brief-' + id, title })).toBeNull();
  });
  it.each(cases)('%s의 공식 사진 전용 조건을 유지한다', (id, title) => {
    expect(getEditorialNewsPhoto({ slug: `policy-brief-${id}`, title, photoPolicy: 'official-only' })).toBeNull();
  });
  it.each([
    ['창덕궁 성정각 왕세자의 하루 전시', 'seongjeonggak'],
    ['전승공예품 전시 소개', 'korean-pottery'],
    ['국립고궁박물관 결혼식 안내', 'palace-museum'],
    ['양육비 선지급 신청 안내', 'calculator'],
    ['아동학대 전담의료기관 지원', 'child-blocks'],
  ])('새 기사의 제목으로도 주제 사진을 찾는다: %s', (title, file) => {
    const article = { slug: 'new-article', title };
    expect(getEditorialNewsPhoto(article)?.url).toBe(`/images/news/${file}.webp`);
    expect(getEditorialNewsPhoto({ ...article, photoPolicy: 'official-only' })).toBeNull();
  });
  it.each(['일반 결혼식 안내', '병원 시설 확충', '도자기 산업 수출', '창덕궁 일반 안내'])('무관한 제목에는 배정하지 않는다: %s', title => {
    expect(getEditorialNewsPhoto({ slug: 'new-article', title })).toBeNull();
  });
  it('아동 보호 자료사진을 피해 아동이나 병원 현장으로 설명하지 않는다', () => {
    const photo = getEditorialNewsPhoto({ slug: 'new-article', title: '아동학대 전담의료기관 지원' });
    expect(photo?.caption).toContain('병원 현장이나 피해 아동을 촬영한 사진이 아닙니다');
  });
});

it('공개 세 편과 후보 아홉 편에 서로 다른 사진을 쓴다', () => {
  const articles = [...cases.slice(0, 5),
    ['148978205', '수도권 주택연금과 전월세 안심신탁'],
    ['148977410', '청년 첫 연금보험료 지원'],
    ['148976475', '청년 경제·금융 강연회'],
    ['148978735', '아동의 잊힐 권리'],
    ['148978839', '온라인 쇼핑몰 구매 취소'],
    ['148978733', '새도약기금 연체채권 매각'],
    ['148977158', '청소년 디지털 안전 포럼']];
  const photos = articles.map(([id, title]) => getEditorialNewsPhoto({ slug: 'policy-brief-' + id, title }));
  expect(photos.every(Boolean)).toBe(true);
  expect(new Set(photos.map(photo => photo?.url)).size).toBe(12);
  expect(new Set(photos.map(photo => photo?.sourceUrl)).size).toBe(12);
});
