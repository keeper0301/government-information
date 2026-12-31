import { decemberPhotos } from './editorial-news-december-images';
import { extraPhotos, communityPhoto } from './editorial-news-community-images';
import type { EditorialNews } from "@/lib/editorial-news-data";
import { getReviewedTopicPhoto, NEWS_TOPIC_PHOTOS } from './editorial-news-topic-images';
import { NEWS_PLACE_PHOTOS } from './editorial-news-place-images';
import { NEWS_FAMILY_PHOTOS } from './editorial-news-family-images';
import { NEWS_ADDITIONAL_PHOTOS } from './editorial-news-additional-images';

export type EditorialNewsPhoto = {
  url: string; alt: string; caption: string; author: string; sourceUrl: string;
  licenseName: string; licenseUrl: string; width: number; height: number;
};

// 기사 사실과 구분되는 자료사진입니다. 사용·변경 허가를 확인한 사진만 등록합니다.
const market: EditorialNewsPhoto = {
  url: "/images/news/jeongeup-market.webp", width: 1200, height: 900,
  alt: "정읍 전통시장의 상점과 장을 보는 사람들 — 2011년 자료사진",
  caption: "정읍 전통시장 · 2011년 자료사진",
  author: "Ulrich Lange",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Traditional_Market_at_Jeongup_1.jpg",
  licenseName: "저작자 표시·동일조건 변경 허락 3.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/deed.ko",
};
const city: EditorialNewsPhoto = {
  url: "/images/news/seoul-city.webp", width: 1280, height: 438,
  alt: "남산에서 바라본 서울 도심 전경 — 2026년 자료사진",
  caption: "서울 도심 전경 · 2026년 자료사진",
  author: "BI3QWQ",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Panoramic_view_of_Seoul,_South_Korea.jpg",
  licenseName: "저작자 표시·동일조건 변경 허락 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/deed.ko",
};
const bloodPressure: EditorialNewsPhoto = {
  url: '/images/news/blood-pressure.webp', width: 1200, height: 1222,
  alt: '팔에 감는 띠와 압력계가 달린 수동 혈압계 자료사진',
  caption: '수동 혈압계 · 2026년 자료사진 · 로뎀에서 사용하는 장비를 촬영한 사진이 아닙니다 · 크기와 형식 변경',
  author: 'Confidence24',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Aneroid_Sphygmomanometer.jpg',
  licenseName: '저작자 표시·동일조건 변경 허락 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
};
const handDynamometer: EditorialNewsPhoto = {
  url: '/images/news/hand-dynamometer.webp', width: 1200, height: 1600,
  alt: '손으로 악력계 손잡이를 쥐고 힘을 측정하는 모습',
  caption: '악력 측정 · 2018년 자료사진 · 김포체력인증센터의 실제 장비가 아닙니다 · 크기와 형식 변경',
  author: 'Ashashyou',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Hand_dynamometer.jpg',
  licenseName: '저작권 포기 선언 1.0 (CC0)',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.ko',
};
const jobSearch: EditorialNewsPhoto = {
  url: '/images/news/job-search.webp', width: 1200, height: 1800,
  alt: '노트북 자판을 두드리는 손',
  caption: '노트북을 사용하는 모습 · 2026년 자료사진 · 실제 제도 참여자 사진이 아닙니다 · 크기와 형식 변경',
  author: 'Shixart1985',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Hands_typing_on_a_laptop_during_work_hours_in_a_modern_office_setting.jpg',
  licenseName: '저작자 표시 2.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/2.0/deed.ko',
};
const calculator: EditorialNewsPhoto = {
  url: "/images/news/calculator.webp", width: 1024, height: 765,
  alt: "계산기와 펜, 수학 메모 — 2011년 자료사진",
  caption: "계산기와 메모 · 2011년 자료사진",
  author: "Smorgasbord",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Math_answers_with_a_pen_and_calculator.jpg",
  licenseName: "저작자 표시·동일조건 변경 허락 3.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/deed.ko",
};

// 기사별로 확인한 자료사진을 우선합니다. 기존 승인 기사의 내용·검수 기록은 바꾸지 않습니다.
export const EDITORIAL_NEWS_IMAGES: Record<string, EditorialNewsPhoto> = {
  'policy-brief-148973548': NEWS_FAMILY_PHOTOS.childcare,
  'policy-brief-148973657': NEWS_FAMILY_PHOTOS.housing,
  'policy-brief-148973472': NEWS_PLACE_PHOTOS.solar,
  'policy-brief-148973473': NEWS_FAMILY_PHOTOS.housing,
  'policy-brief-148973064': NEWS_FAMILY_PHOTOS.housing,
  'policy-brief-148973168': calculator,
  "onnuri-reform-shop-checklist-2026": market,
  'policy-brief-148972905': NEWS_TOPIC_PHOTOS.tourism,
  'policy-brief-148972990': NEWS_TOPIC_PHOTOS.language,
  'policy-brief-148972997': NEWS_TOPIC_PHOTOS.vaccination,
  'policy-brief-148973033': NEWS_TOPIC_PHOTOS.exhibition,
  'policy-brief-148973136': NEWS_TOPIC_PHOTOS.animal,
  'policy-brief-148973211': NEWS_TOPIC_PHOTOS.rural,
  'policy-brief-148973175': NEWS_TOPIC_PHOTOS.palace,
  'policy-brief-148973216': NEWS_TOPIC_PHOTOS.education,
  'policy-brief-148973020': NEWS_TOPIC_PHOTOS.gyeongju,
};
const gpuServer: EditorialNewsPhoto = {
  url: '/images/news/gpu-server.webp', width: 1200, height: 800,
  alt: '인공지능 연산용 서버와 저장장치가 설치된 모습 · 2018년 자료사진',
  caption: '인공지능 연산용 서버 · 2018년 자료사진 · 실제 정부 배분 장비가 아닙니다 · 크기·형식 변경',
  author: 'Qdrddr', sourceUrl: 'https://commons.wikimedia.org/wiki/File:NetApp_ONTAP_AI.jpg',
  licenseName: '저작자 표시·동일조건 변경 허락 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko',
};
export const EDITORIAL_PHOTO_URLS = [gpuServer.url, market.url, city.url, calculator.url, jobSearch.url, bloodPressure.url, handDynamometer.url,
  ...Array.from(decemberPhotos.values(), entry => entry.photo.url),
  ...Object.values(extraPhotos).map(photo => photo.url),
  ...Object.values(NEWS_ADDITIONAL_PHOTOS).map(photo => photo.url),
  ...Object.values(NEWS_FAMILY_PHOTOS).map(photo => photo.url),
  ...Object.values(NEWS_PLACE_PHOTOS).map(photo => photo.url),
  ...Object.values(NEWS_TOPIC_PHOTOS).map(photo => photo.url)];
export function getEditorialNewsPhoto(article: Pick<EditorialNews, "slug" | "title" | "photoPolicy">
  & Partial<Pick<EditorialNews, "answer">>): EditorialNewsPhoto | null {
  if (EDITORIAL_NEWS_IMAGES[article.slug]) return EDITORIAL_NEWS_IMAGES[article.slug];
  // 이번에 확인·승인한 지정 사진 외에는 기존 공식 사진 전용 조건을 지킵니다.
  if (article.photoPolicy === 'official-only') return null;
  if (article.slug === 'policy-brief-148979053') {
    return /GPU|그래픽\s*처리\s*장치/iu.test(article.title) && /배분|공급|지원|할당|배정/u.test(article.title)
      ? gpuServer : null;
  }
  // 전국 공통 상한을 설명하는 기사입니다. 제목이 다른 주제로 바뀌면 일반 사진도 붙이지 않습니다.
  if (article.slug === 'policy-brief-148978745') {
    if (!/대학/u.test(article.title) || !/등록금/u.test(article.title)
      || !/인상/u.test(article.title) || !/한도|상한/u.test(article.title)) return null;
    const photo = extraPhotos['busan-campus'];
    return { ...photo, alt: '부산대학교 옛 정문 무지개문 · 2008년 자료사진',
      caption: photo.caption + ' · 부산대학교의 실제 인상 여부를 나타내지 않습니다' };
  }
  const december = decemberPhotos.get(article.slug);
  if (december) return december.topic.test(article.title) ? december.photo : null;
  // 기존 자료사진의 원작자와 허가 정보는 유지하고 기사별 설명만 구분합니다.
  if (article.slug === 'policy-brief-148978646' && /중소기업/.test(article.title)
    && /소득세/.test(article.title) && /감면/.test(article.title))
    return { ...calculator, caption: calculator.caption + ' · 실제 세금 계산 내역이 아닙니다 · 크기·형식 변경' };
  if (article.slug === 'policy-brief-148978733' && /새도약\s*기금|연체\s*채권/.test(article.title))
    return { ...calculator, caption: calculator.caption + ' · 실제 채무자의 기록이 아닙니다 · 크기·형식 변경' };
  const reviewed = getReviewedTopicPhoto(article.slug, article.title);
  if (reviewed !== undefined) return reviewed;
  // 제목이 달라진 지정 기사에 일반 아파트나 박물관 사진이 붙지 않도록 먼저 판정합니다.
  if (article.slug === 'policy-brief-148978010')
    return /소형\s*주택/.test(article.title) && /공원|녹지/.test(article.title) ? NEWS_TOPIC_PHOTOS.housingPark : null;
  if (article.slug === 'policy-brief-148976227')
    return /동자동/.test(article.title) && /공공\s*주택/.test(article.title) ? NEWS_TOPIC_PHOTOS.seoulStation : null;
  if (article.slug === 'policy-brief-148974473')
    return /고결(?![가-힣])/.test(article.title) && /신부|부부|결혼|예식|혼례/.test(article.title)
      ? NEWS_TOPIC_PHOTOS.traditionalWedding : null;
  if (article.slug === 'policy-brief-148977310' && /국민\s*취업\s*지원\s*제도|구직\s*촉진\s*수당/.test(article.title))
    return jobSearch;
  if (/청소년/.test(article.title) && /디지털\s*안전|Digital\s*SAFE/i.test(article.title)) {
    const alt = '스마트폰으로 대화하는 모습 · 2018년 자료사진';
    return { ...extraPhotos['mobile-chat'], alt, caption: alt + ' · 실제 행사 사진이 아닙니다 · 크기와 형식 변경' };
  }
  if (article.slug === 'policy-brief-148977065' && /성수동.*소담상회/.test(article.title))
    return { ...city, caption: city.caption + ' · 성수동 매장 사진이 아닙니다' };
  if (article.slug === 'policy-brief-148975793' && /학교/.test(article.title) && /점자/.test(article.title)) {
    const school = extraPhotos['school-gate'];
    return { ...school, caption: school.caption + ' · 취재 학교와 무관합니다' };
  }
  // 원문에서 확인한 전시 장소와 일상 건강 점검을 해당 두 기사에만 연결합니다.
  if (article.slug === 'policy-brief-148977311' && /예비\s*문화\s*유산/.test(article.title))
    return { ...NEWS_ADDITIONAL_PHOTOS.museum,
      caption: '국립고궁박물관 입구 · 2024년 자료사진 · 전시 현장을 촬영한 사진이 아닙니다 · 크기와 형식 변경' };
  if (article.slug === 'policy-brief-148977850' && /로뎀/.test(article.title)
    && /의료|건강\s*관리|혈압|활력\s*징후/.test(article.title)) return bloodPressure;
  // 원문에서 확인한 주거·혈압 검사·악력 측정에만 연결합니다.
  if (article.slug === 'policy-brief-148978630' && /공적\s*임대/.test(article.title))
    return NEWS_FAMILY_PHOTOS.housing;
  if (article.slug === 'policy-brief-148977958' && /(?:노동자|근로자)\s*건강\s*(?:센터|안전망)/.test(article.title))
    return { ...bloodPressure,
      caption: '수동 혈압계 · 2026년 자료사진 · 김포근로자건강센터의 실제 장비가 아닙니다 · 크기와 형식 변경' };
  if (article.slug === 'policy-brief-148977959' && /체력\s*인증\s*센터/.test(article.title))
    return handDynamometer;
  const community = communityPhoto(article.slug, article.title);
  if (community) return community;
  if (article.slug === 'policy-brief-148974407'
    || (/창덕궁/.test(article.title) && /성정각|왕세자의 하루/.test(`${article.title} ${article.answer ?? ''}`)))
    return NEWS_ADDITIONAL_PHOTOS.seongjeonggak;
  if (/고궁박물관/.test(article.title) && /결혼|예식/.test(article.title)) return NEWS_ADDITIONAL_PHOTOS.museum;
  if (/전통공예품|전승공예품|K-CRAFT/i.test(article.title)) return NEWS_ADDITIONAL_PHOTOS.pottery;
  if (/새싹지킴이병원|아동학대/.test(article.title)) return NEWS_ADDITIONAL_PHOTOS.childProtection;
  if (/양육비\s*선지급/.test(article.title)) return calculator;
  if (/한복/.test(article.title)) return NEWS_FAMILY_PHOTOS.hanbok;
  if (/임산부|임신|산모|산후조리/.test(article.title)) return NEWS_FAMILY_PHOTOS.pregnancy;
  // 목록은 본문을 제외하므로 두 화면에 공통인 검수된 요약에서 방문지를 확인합니다.
  if (/공주/.test(article.title) && /여행|관광|명소/.test(article.title) && /공산성/.test(article.answer ?? ''))
    return NEWS_PLACE_PHOTOS.gongsanseong;
  if (/어린이집|유치원/.test(article.title)) return NEWS_FAMILY_PHOTOS.childcare;
  if (/공공주택|공공분양|공공임대|주택.*(?:모집|공급)|(?:모집|공급).*주택/.test(article.title)) return NEWS_FAMILY_PHOTOS.housing;
  if (/태양광/.test(article.title)) return NEWS_PLACE_PHOTOS.solar;
  if (/동래온천/.test(article.title)) return NEWS_PLACE_PHOTOS.dongnae;
  if (/공산성/.test(article.title)) return NEWS_PLACE_PHOTOS.gongsanseong;
  if (/하이패스|고속도로.*할인|통행료/.test(article.title)) return NEWS_PLACE_PHOTOS.hipass;
  if (/백신|예방접종/.test(article.title)) return NEWS_TOPIC_PHOTOS.vaccination;
  // 외국어·중국어·다국어 안의 '국어'는 한국어를 뜻하지 않습니다.
  if (/우리말|한글|외래어|다듬은 말|한국어|(?:^|[^가-힣])국어/.test(article.title)) return NEWS_TOPIC_PHOTOS.language;
  if (/반려동물|반려견|유기견|동물보호|동물사랑/.test(article.title)) return NEWS_TOPIC_PHOTOS.animal;
  if (/청와대\s*사랑채/.test(article.title)) return NEWS_TOPIC_PHOTOS.exhibition;
  if (/농촌|농가|농업/.test(article.title)) return NEWS_TOPIC_PHOTOS.rural;
  if (/관광.*(?:취업|구직|일자리|커리어)/.test(article.title)) return NEWS_TOPIC_PHOTOS.tourism;
  if (/금융|신용|대출|세금|연금|보험|지원금/.test(article.title)) return calculator;
  if (/온누리|전통시장|소상공인|자영업|상권/.test(article.title)) return market;
  // 관련 자료사진이 없는 글에 서울 사진을 임의로 넣지 않습니다.
  return null;
}
