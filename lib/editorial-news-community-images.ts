import type { EditorialNewsPhoto } from './editorial-news-images';
import { NEWS_TOPIC_PHOTOS } from './editorial-news-topic-images';

export const extraPhotos = {
  'busan-campus': {
    url: '/images/news/busan-campus.webp', width: 1200, height: 900,
    alt: '부산대학교 교정 · 2008년 자료사진', caption: '부산대학교 교정 · 2008년 자료사진 · 크기와 형식 변경',
    author: 'Hansol Jeong',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Pusan_Natl_Univ_by_Ficell_006.jpg',
    licenseName: '퍼블릭 도메인',
    licenseUrl: 'https://creativecommons.org/publicdomain/mark/1.0/deed.ko',
  },
  'school-gate': {
    url: '/images/news/school-gate.webp', width: 1200, height: 847,
    alt: '울산 대현초등학교 정문 · 2013년 자료사진', caption: '울산 대현초등학교 정문 · 2013년 자료사진 · 크기와 형식 변경',
    author: 'Rystheguy',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Front_Entrance_of_Daehyun_Elementary_School_in_Ulsan.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/deed.ko',
  },
  'seoul-bus': {
    url: '/images/news/seoul-bus.webp', width: 1200, height: 790,
    alt: '서울 시내버스 · 2014년 자료사진', caption: '서울 시내버스 · 2014년 자료사진 · 크기와 형식 변경',
    author: 'Minseong Kim',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Seoul_Bus_Route_7017.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  },
  'mobile-chat': {
    url: '/images/news/mobile-chat.webp', width: 1200, height: 901,
    alt: '스마트폰으로 대화하는 모습 · 2018년 자료사진 (마들랜 실제 화면과 다름)', caption: '스마트폰으로 대화하는 모습 · 2018년 자료사진 (마들랜 실제 화면과 다름) · 크기와 형식 변경',
    author: 'Santeri Viinamäki',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Whatsapp_chatting_outdoor_20180808.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  },
  'national-library': {
    url: '/images/news/national-library.webp', width: 1200, height: 800,
    alt: '국립중앙도서관 본관 · 2019년 자료사진', caption: '국립중앙도서관 본관 · 2019년 자료사진 · 크기와 형식 변경',
    author: 'Kso19840627',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:190902_%EA%B5%AD%EB%A6%BD%EC%A4%91%EC%95%99%EB%8F%84%EC%84%9C%EA%B4%80_%EB%B3%B8%EA%B4%80_%EC%A0%84%EA%B2%BD002.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  },
  'bukchon': {
    url: '/images/news/bukchon.webp', width: 1200, height: 800,
    alt: '서울 북촌 한옥마을 골목 · 2024년 자료사진', caption: '서울 북촌 한옥마을 골목 · 2024년 자료사진 · 크기와 형식 변경',
    author: 'Basile Morin',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Bukchon-ro_11-gil_street_with_hanok_houses_at_sunrise_in_Bukchon_Hanok_Village_Seoul.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  },
} satisfies Record<string, EditorialNewsPhoto>;

// 재작성된 제목도 원문 번호로 연결하고 새 기사에는 구체적인 주제만 적용합니다.
export function communityPhoto(slug: string, title: string) {
  const matches = (id: string, topic: RegExp) => slug === 'policy-brief-' + id || topic.test(title);
  if (matches('148977322', /국립중앙도서관/)) return extraPhotos['national-library'];
  if (matches('148977382', /학교.*(?:경비인력|출입\s*통제|방문예약)/)) return extraPhotos['school-gate'];
  if (matches('148977156', /지역\s*대학\s*육성|부산대학교/)) return extraPhotos['busan-campus'];
  if (matches('148976900', /마들랜|청소년\s*채팅\s*상담/)) return extraPhotos['mobile-chat'];
  if (matches('148977305', /모두의\s*카드|시내버스\s*요금/)) return extraPhotos['seoul-bus'];
  if (matches('148976786', /북촌\s*한옥마을/)) return extraPhotos.bukchon;
  if (matches('148977388', /지역관광\s*대전환/)) return NEWS_TOPIC_PHOTOS.gyeongju;
  return null;
}
