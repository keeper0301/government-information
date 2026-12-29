import type { EditorialNewsPhoto } from './editorial-news-images';

// 이용 조건을 직접 확인한 주제별 자료사진입니다. 기사 현장이나 정책 대상을 뜻하지 않습니다.
export const NEWS_TOPIC_PHOTOS: Record<string, EditorialNewsPhoto> = {
  housingPark: {
    url: '/images/news/housing-park.webp', width: 1200, height: 1600,
    alt: '서울 도봉구 중랑천 공원과 주변 아파트 · 자료사진', author: 'Ox1997cow',
    caption: '서울 도봉구 중랑천 공원과 주변 아파트 · 2023년 자료사진 · 완화안 적용 단지를 뜻하지 않습니다 · 크기·형식 변경',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Dobong-gu_Jungnangcheon_Park.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  },
  seoulStation: {
    url: '/images/news/seoul-station.webp', width: 1200, height: 1600,
    alt: '서울역 외관 · 자료사진', author: 'Striker9498',
    caption: '서울역 외관 · 2025년 자료사진 · 동자동 공공주택 사업지나 조감도가 아닙니다 · 크기·형식 변경',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:20250429_%EC%84%9C%EC%9A%B8%EC%97%AD.jpg',
    licenseName: '저작자가 제한 없이 이용 허락 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ko',
  },
  traditionalWedding: {
    url: '/images/news/traditional-wedding.webp', width: 1200, height: 900,
    alt: '용인 한국민속촌 전통 혼례상 · 자료사진', author: 'Matt and Nayoung Wilson',
    caption: '용인 한국민속촌 전통 혼례상 · 2007년 자료사진 · 실제 고결 결혼식이 아닙니다 · 크기·형식 변경',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Korean_traditional_wedding_ceremony-02.jpg',
    licenseName: '저작자 표시 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/deed.ko',
  },
  palace: {
    url: '/images/news/deoksugung.webp', width: 1200, height: 912,
    alt: '덕수궁 돈덕전 외관 — 2024년 자료사진, 특별전 내부 사진이 아닙니다',
    caption: '덕수궁 돈덕전 외관 · 2024년 자료사진', author: 'Mobius6',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Deoksugung_Palace_20240409_048.jpg',
    licenseName: '저작자 표시 이용 허락 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/deed.ko',
  },
  education: {
    url: '/images/news/education-books.webp', width: 1200, height: 1393,
    alt: '나이지리아 대학 도서관의 서가 — 2023년 자료사진, 협력 참여 대학을 뜻하지 않습니다',
    caption: '나이지리아 대학 도서관 서가 · 2023년 자료사진', author: 'Hussy~B',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Library_books_1.jpg',
    licenseName: '저작자가 제한 없이 이용 허락 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ko',
  },
  gyeongju: {
    url: '/images/news/bulguksa.webp', width: 1200, height: 829,
    alt: '경주 불국사의 회랑과 연등 — 2022년 자료사진',
    caption: '경주 불국사 회랑 · 2022년 자료사진', author: 'Bernard Gagnon',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Bulguksa_04.jpg',
    licenseName: '저작자가 제한 없이 이용 허락 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ko',
  },
  tourism: {
    url: '/images/news/tour-guide.webp', width: 1134, height: 759,
    alt: '영국의 관광 안내자가 방문객에게 설명하는 모습 — 2004년 자료사진',
    caption: '영국 관광 안내자 · 2004년 자료사진', author: 'Si Griffiths',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Tour_Guide.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/deed.ko',
  },
  language: {
    url: '/images/news/hangul.webp', width: 1200, height: 900,
    alt: '훈민정음 해례본의 펼친 지면 — 자료사진',
    caption: '훈민정음 해례본 · 2007년 공개된 자료사진', author: 'Kbarends',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Hunminjeongeumhaerye.jpg',
    licenseName: '저작자가 제한 없이 이용 허락',
    licenseUrl: 'https://commons.wikimedia.org/wiki/File:Hunminjeongeumhaerye.jpg#Licensing',
  },
  vaccination: {
    url: '/images/news/vaccination.webp', width: 1200, height: 675,
    alt: '영국의 첫 코로나19 예방접종에 사용된 주사기와 백신병 전시 — 2024년 자료사진',
    caption: '영국 코로나19 예방접종 도구 전시 · 2024년 자료사진', author: 'The wub',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Vial_and_syringe_used_for_first_COVID-19_vaccination.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  },
  exhibition: {
    url: '/images/news/sarangchae.webp', width: 1200, height: 726,
    alt: '청와대 사랑채 건물 외관 — 2014년 자료사진',
    caption: '청와대 사랑채 외관 · 2014년 자료사진', author: '코리아넷·해외문화홍보원 전한',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Korea_Cheongwadae_Sarangchae_02_(14276967121).jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/deed.ko',
  },
  animal: {
    url: '/images/news/dog.webp', width: 800, height: 450,
    alt: '풀밭에 서 있는 반려견 두 마리 — 2010년 자료사진',
    caption: '반려견 두 마리 · 2010년 자료사진', author: 'Ken Billington',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Dog_(Canis_lupus_familiaris)_(5).JPG',
    licenseName: '저작자 표시·동일조건 변경 허락 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/deed.ko',
  },
  rural: {
    url: '/images/news/rural-trip.webp', width: 1200, height: 900,
    alt: '전남 고흥의 논과 산이 보이는 농촌 풍경 — 2006년 자료사진',
    caption: '전남 고흥 농촌 풍경 · 2006년 자료사진', author: 'Steve46814',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Korea-Goheung-Rice_fields_in_rural_Goheung.JPG',
    licenseName: '저작자 표시·동일조건 변경 허락 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/deed.ko',
  },
  'pension-housing': {
    url: '/images/news/pension-housing.webp', width: 1200, height: 800,
    alt: '서울 방배동 아파트 입구 · 자료사진',
    caption: '서울 방배동 아파트 입구 · 2015년 자료사진 · 실제 주택연금 가입 주택이 아닙니다 · 크기·형식 변경',
    author: '최광모', sourceUrl: 'https://commons.wikimedia.org/wiki/File:20150209%EB%B0%A9%EB%B0%B0%EB%9E%98%EB%AF%B8%EC%95%8869.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  },
  'first-pension': {
    url: '/images/news/first-pension.webp', width: 1200, height: 900,
    alt: '선반에 놓인 돼지저금통 · 자료사진',
    caption: '선반에 놓인 돼지저금통 · 2026년 자료사진 · 실제 연금 납부 방식과 무관합니다 · 크기·형식 변경',
    author: 'Reaedna', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Piggy_bank.jpg',
    licenseName: '저작자 표시 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/deed.ko',
  },
  'finance-lecture': {
    url: '/images/news/finance-lecture.webp', width: 1200, height: 402,
    alt: '인도 교육기관의 강의실 · 자료사진',
    caption: '인도 교육기관의 강의실 · 2025년 자료사진 · 실제 강연 장소가 아닙니다 · 크기·형식 변경',
    author: 'RaahilK', sourceUrl: 'https://commons.wikimedia.org/wiki/File:A_lecture_hall_at_SPJIMR.jpg',
    licenseName: '저작자가 제한 없이 이용 허락 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ko',
  },
  'privacy-padlock': {
    url: '/images/news/privacy-padlock.webp', width: 1200, height: 800,
    alt: '나무 문에 채워진 자물쇠 · 자료사진',
    caption: '나무 문에 채워진 자물쇠 · 2007년 자료사진 · 실제 삭제 요청 화면이 아닙니다 · 크기·형식 변경',
    author: 'Nino Barbieri', sourceUrl: 'https://commons.wikimedia.org/wiki/File:-_Padlock_-.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 2.5',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.5/deed.ko',
  },
  'shopping-card': {
    url: '/images/news/shopping-card.webp', width: 1200, height: 801,
    alt: '노트북 앞에서 결제 카드를 든 모습 · 자료사진',
    caption: '노트북 앞에서 결제 카드를 든 모습 · 2022년 자료사진 · 실제 분쟁 당사자가 아닙니다 · 크기·형식 변경',
    author: 'Shixart1985', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Close-up_of_a_woman_looking_at_a_credit_card_while_working_on_her_laptop.jpg',
    licenseName: '저작자 표시 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0/deed.ko',
  },
  'training-lab': {
    url: '/images/news/training-lab.webp', width: 1200, height: 800,
    alt: '컴퓨터가 놓인 인공지능 실습실 · 자료사진',
    caption: '컴퓨터가 놓인 인공지능 실습실 · 2023년 자료사진 · 실제 지원 대상 훈련기관이 아닙니다 · 크기·형식 변경',
    author: 'ManoBV16', sourceUrl: 'https://commons.wikimedia.org/wiki/File:AI_Lab_1.jpg',
    licenseName: '저작자가 제한 없이 이용 허락 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ko',
  },
  'exam-hall': {
    url: '/images/news/exam-hall.webp', width: 1200, height: 901,
    alt: '책상이 줄지어 놓인 해외 시험장 · 자료사진',
    caption: '책상이 줄지어 놓인 해외 시험장 · 2022년 자료사진 · 실제 국내 공무원 시험장이 아닙니다 · 크기·형식 변경',
    author: 'Snooze123', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Aula_de_ex%C3%A1menes_Caminos.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  },
  'debt-headset': {
    url: '/images/news/debt-headset.webp', width: 1200, height: 900,
    alt: '전화 상담용 헤드셋 · 자료사진',
    caption: '전화 상담용 헤드셋 · 2017년 자료사진 · 실제 상담센터 장비가 아닙니다 · 크기·형식 변경',
    author: 'Антон Пищулин', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Headset_Panasonic_RP-TCA430.jpg',
    licenseName: '저작자 표시·동일조건 변경 허락 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
  },
  'yeouido-finance': {
    url: '/images/news/yeouido-finance.webp', width: 1200, height: 901,
    alt: '서울 여의도 금융가 전경 · 자료사진',
    caption: '서울 여의도 금융가 전경 · 2024년 자료사진 · 실제 신용평가 기관을 뜻하지 않습니다 · 크기·형식 변경',
    author: 'S h y numis', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Skyline_of_Yeouido,_a_prominent_finance_district_in_Seoul.jpg',
    licenseName: '저작자 표시 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/deed.ko',
  },
};

// 미지정 글만 기존 규칙으로 넘기고, 지정 글의 주제가 달라지면 사진을 보류합니다.
export function getReviewedTopicPhoto(slug: string, title: string): EditorialNewsPhoto | null | undefined {
  switch (slug) {
    case 'policy-brief-148978205':
      return /주택\s*연금/.test(title) ? NEWS_TOPIC_PHOTOS['pension-housing'] : null;
    case 'policy-brief-148977410':
      return /연금\s*보험료/.test(title) ? NEWS_TOPIC_PHOTOS['first-pension'] : null;
    case 'policy-brief-148976475':
      return /금융/.test(title) && /강연|강의/.test(title) ? NEWS_TOPIC_PHOTOS['finance-lecture'] : null;
    case 'policy-brief-148978735':
      return /잊힐\s*권리|자녀\s*사진/.test(title) ? NEWS_TOPIC_PHOTOS['privacy-padlock'] : null;
    case 'policy-brief-148978839':
      return /쇼핑몰/.test(title) && /취소|탈퇴/.test(title) ? NEWS_TOPIC_PHOTOS['shopping-card'] : null;
    case 'policy-brief-148978843':
      return /내일\s*배움\s*카드/.test(title) && /직업\s*훈련|(?:AI|인공지능)\s*훈련/i.test(title)
        ? NEWS_TOPIC_PHOTOS['training-lab'] : null;
    case 'policy-brief-148978853':
      return /공무원\s*(?:채용\s*)?시험/.test(title) && /금속\s*탐지|부정\s*행위|통신\s*기기/.test(title)
        ? NEWS_TOPIC_PHOTOS['exam-hall'] : null;
    case 'policy-brief-148977837':
      return /채무\s*(?:상담|조정)|빚(?:을|이|으로|에)?(?![가-힣])|(?<!\d)1375(?!\d|\s*년)/.test(title)
        ? NEWS_TOPIC_PHOTOS['debt-headset'] : null;
    case 'policy-brief-148978737':
      return /피치/.test(title) && /신용|등급/.test(title) ? NEWS_TOPIC_PHOTOS['yeouido-finance'] : null;
  }
  return undefined;
}
