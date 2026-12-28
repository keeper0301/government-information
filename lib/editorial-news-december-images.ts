import type { EditorialNewsPhoto } from './editorial-news-images';

// 원문 번호, 제목 조건, 설명, 크기, 촬영자, 허가 조건, 공용 저장소 원본 파일명 순서입니다.
const sources: [string, RegExp, string, number, number, string, string, string][] = [
  ['148977349', /자선\s*냄비|^(?=.*기부)(?=.*(?:연말|크리스마스|구세군))/, '미국 미시간주 구세군 자선냄비 · 2011년', 1200, 763,
    'Dwight Burdette', 'by/3.0',
    'Salvation_Army_red_kettle_at_supermarket_entrance_Ypsilanti_Michigan.JPG'],
  ['148977736', /방송\s*대상|(?:방미통위|방송미디어통신위원회).*수상작/, '프랑스 방송용 카메라 · 2012년', 1200, 900,
    'Nabukodinosaure', 'by-sa/4.0',
    'Sony_HDC-1550_HDVS.JPG'],
  ['148978611', /특수\s*외국어|몽골\s*문화\s*탐구/, '미국 매사추세츠주 학교의 스페인어 수업 · 2014년', 1200, 896,
    'Neddy1234', 'by-sa/3.0',
    'Spanish_class.jpg'],
  ['148977302', /사회연대경제|지역\s*소멸/, '고양 킨텍스 외관 · 2017년', 1200, 796,
    '뭘로할까', 'by-sa/4.0',
    '킨텍스.jpg'],
  ['148978634', /코리아\s*그랜드\s*세일/, '서울 명동 야간 상점가 · 2011년', 932, 1200,
    'Ken Eckert', 'by-sa/4.0',
    'Myeongdong_Neon_at_Night,_Seoul.jpg'],
  ['148978638', /^(?=.*장병)(?=.*안전)/, '1973년 국군의 날 행사', 1200, 810,
    'Baek, Jong-sik', 'by-sa/2.5',
    'Armed_Forces_Day_of_South_Korea_(1973)_1.jpg'],
  ['148978647', /신약|바이오\s*기술/, '실험실 연구 · 2016년', 1200, 800,
    'Yakuzakorat', 'by/4.0',
    'Scientists_are_working_in_the_lab.9.jpg'],
  ['148978652', /안전\s*일터|산업안전/, '안전모 · 2018년', 1200, 925,
    'Wishofflying', 'by-sa/4.0',
    'Ameriza-entilated_safety_helmet.jpg'],
  ['148978729', /외국인\s*관광객|방한\s*관광/, '인천공항 입국장 · 2024년', 1200, 900,
    'Narubaru7', 'by/4.0',
    '인천공항T1_로비_도착_전경_2024.jpg'],
  ['148978740', /한미\s*(외교|동맹)/, '주한 미국대사관 · 2010년', 1200, 900,
    'Meniscus', 'zero',
    'USA_Embassy_Building_in_Seoul.jpg'],
  ['148978746', /^(?=.*명동)(?=.*(인파|안전))/, '서울 명동 거리 · 2012년', 1200, 800,
    'ume-y', 'by/2.0',
    'Myeongdong_2012-05-03.jpg'],
  ['148978749', /^(?=.*철도)(?=.*작업)/, '철도 선로 · 2016년', 1200, 858,
    'Jules Grandgagnage', 'by-sa/3.0',
    'Close-up_of_railway_track.jpg'],
  ['148978753', /^(?=.*부탄)(?=.*부과금)/, '액화석유가스 용기 · 2005년경', 1200, 1600,
    'Evil Monkey', 'by/2.5',
    'LPG_cylinders.JPG'],
  ['148978756', /^(?=.*공공기관)(?=.*이전)/, '정부세종청사 · 2019년', 1200, 675,
    '*Youngjin', 'by-sa/3.0',
    'Government_Complex_Sejong_20190611_Main_Entrance.jpg'],
  ['148978760', /^(?=.*서귀포)(?=.*우박)/, '미국 국립강력폭풍연구소의 우박 사진', 1200, 777,
    'NOAA / NSSL (nssl0001)', 'mark',
    'Granizo.jpg'],
  ['148978835', /^(?=.*국도)(?=.*개통)/, '일반국도 6호선 용담대교 · 2009년', 1200, 900,
    'G43', 'by/3.0',
    'Korea_National_Road_6.jpg'],
  ['148978841', /^(?=.*종이팩)(?=.*(분리|배출))/, '음료 포장용 종이팩 · 2011년', 688, 900,
    'Tetra Pak', 'by-sa/2.0',
    'Tetra_Pak_packaging_portfolio_I_medium_size.jpg'],
  ['148978844', /비대면\s*진료/, '원격 진료 · 2020년', 1200, 675,
    'Ceibos', 'by-sa/4.0',
    'Doctor_attending_by_teleconsultation.jpg'],
  ['148978847', /주가\s*누르기/, '필리핀 증시 전광판 · 2008년', 640, 480,
    'Katrina.Tuliao', 'by/2.0',
    'Philippine-stock-market-board.jpg'],
  ['148978849', /복지용\s*쌀|현미/, '조리된 현미밥 · 2024년', 1200, 900,
    'Ceeseven', 'by-sa/4.0',
    'Bowl_of_Cooked_Brown_Rice.jpg'],
  ['148978850', /수출\s*(바우처|성장패키지)/, '부산항 컨테이너 터미널 · 2018년', 1200, 900,
    'Gunnar.Kaestle', 'zero',
    '2018-10-20_Busan_Harbor_Bridge_with_Container_Terminal.jpg'],
  ['148978858', /조선사|중소조선/, '울산 현대중공업 조선소 전경 · 2023년', 1200, 675,
    'Wvdp', 'zero',
    'Hyundai_Heavy_Industries_Ulsan_Shipyard_from_Jujeon_Beacon_Mound_-_2023-07-24.jpg'],
];

function license(code: string) {
  if (code === 'zero' || code === 'mark') return {
    licenseName: code === 'zero' ? '저작권 포기 1.0' : '퍼블릭 도메인 표시 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/' + code + '/1.0/deed.ko',
  };
  const [type, version] = code.split('/');
  return {
    licenseName: (type === 'by-sa' ? '저작자 표시·동일조건 변경 허락 ' : '저작자 표시 ') + version,
    licenseUrl: 'https://creativecommons.org/licenses/' + code + '/deed.ko',
  };
}

export const decemberPhotos = new Map(sources.map(([id, topic, label, width, height, author, code, file]) => {
  const photo: EditorialNewsPhoto = {
    url: '/images/news/dec-' + id + '.webp', width, height, author,
    alt: label + ' · 자료사진',
    caption: label + ' · 자료사진 · 기사 속 현장이나 대상이 아닙니다 · 크기·형식 변경',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file),
    ...license(code),
  };
  return ['policy-brief-' + id, { topic, photo }] as const;
}));
