import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync } from "node:fs";
import sharp from "sharp";
import { EDITORIAL_NEWS } from "@/lib/editorial-news-data";
import { EDITORIAL_PHOTO_URLS, getEditorialNewsPhoto } from "@/lib/editorial-news-images";
import { NEWS_TOPIC_PHOTOS } from "@/lib/editorial-news-topic-images";
import { safeNewsThumbnailUrl } from "@/lib/news-thumbnail";
import { EditorialNewsCards, EditorialNewsDetail } from "@/components/news/editorial-news-pages";

vi.mock("@/lib/policy-guides", () => ({ getGuides: async () => [] }));
const automatic = { ...EDITORIAL_NEWS[0], slug: "policy-brief-148972905",
  title: "중장년 구직자 관광산업 취업 지원", automaticPublication: { checkedAt: "2026-10-07T00:00:00Z", sourceHash: "검사용" } };

describe("자동 뉴스 자료사진", () => {
  it.each([['한복문화주간 행사 안내', 'hanbok'], ['임산부의 날 지원 서비스', 'pregnancy']])(
    '새 자동 기사에 관련 사진과 출처를 연결한다: %s', async (title, file) => {
      const article = { ...automatic, slug: 'new-automatic-topic', title };
      const html = renderToStaticMarkup(await EditorialNewsDetail({ article }));
      expect(html).toContain(`/images/news/${file}.webp`);
      expect(html).toContain('자료사진');
      expect(html).toContain('publicdomain/zero/1.0/deed.ko');
      expect(getEditorialNewsPhoto({ ...article, photoPolicy: 'official-only' })).toBeNull();
    });
  it('공주 여행의 요약 방문지를 확인하며 다른 공주 언급으로 사진을 선택하지 않는다', () => {
    const article = { slug: 'new-travel', title: '제철 밤을 즐기는 공주 여행',
      answer: '공산성에서 백제 성곽을 살펴볼 수 있다.' };
    expect(getEditorialNewsPhoto(article)?.url).toContain('gongsanseong');
    expect(getEditorialNewsPhoto({ ...article, answer: '' })).toBeNull();
    expect(getEditorialNewsPhoto({ ...article, title: '동화 속 공주 이야기' })).toBeNull();
    expect(getEditorialNewsPhoto({ ...article, photoPolicy: 'official-only' })).toBeNull();
  });
  it('본문이 빠진 목록에도 상세와 같은 공산성 사진과 출처를 표시한다', async () => {
    const article = { ...automatic, slug: 'new-gongju', title: '제철 밤을 즐기는 공주 여행',
      answer: '공주에서는 공산성과 마곡사를 비교해 여행을 계획할 수 있습니다.',
      sections: [{ heading: '방문지', paragraphs: ['공산성에서 백제 성곽을 살펴볼 수 있습니다.'] }] };
    const card = renderToStaticMarkup(<EditorialNewsCards articles={[{ ...article, sections: [] }]} />);
    const detail = renderToStaticMarkup(await EditorialNewsDetail({ article }));
    for (const html of [card, detail]) {
      expect(html).toContain('gongsanseong-');
      expect(html).toContain('Gongsanjeong_Pavilion_of_Gongsanseong_Fortress.jpg');
    }
  });
  it.each([
    ['148973548', 'child-blocks', 'Bobjgalindo', '2010', '해당 어린이집·유치원 사진이 아닙니다', 'A_pile_of_alphabet_wooden_blocks.jpg', 'licenses/by/4.0'],
    ['148973657', 'housing-apartments', 'Samuel Orchard', '2008', '기사에서 모집하는 주택이나 지역을 뜻하지 않습니다', 'Apartment_blocks_in_Eomgung-dong_of_Busan,_Korea-01.jpg', 'licenses/by-sa/2.0'],
    ['148973175', 'deoksugung', 'Mobius6', '2024', '특별전 내부 사진이 아닙니다', 'Deoksugung_Palace_20240409_048.jpg', 'licenses/by/4.0'],
    ['148973216', 'education-books', 'Hussy~B', '2023', '협력 참여 대학을 뜻하지 않습니다', 'Library_books_1.jpg', 'publicdomain/zero/1.0'],
    ['148973020', 'bulguksa', 'Bernard Gagnon', '2022', '회랑', 'Bulguksa_04.jpg', 'publicdomain/zero/1.0'],
  ])('새 공개 기사 %s의 목록·상세·검색 자료에 사진과 맥락을 표시한다', async (id, file, author, year, context, source, license) => {
    const article = { ...automatic, slug: `policy-brief-${id}` };
    const card = renderToStaticMarkup(<EditorialNewsCards articles={[article]} />);
    const detail = renderToStaticMarkup(await EditorialNewsDetail({ article }));
    for (const html of [card, detail]) {
      expect(html).toContain(`${file}-`);
      expect(html).toContain(author);
      expect(html).toContain(year);
      expect(html).toContain(context);
      expect(html).toContain(`https://commons.wikimedia.org/wiki/File:${source}`);
      expect(html).toContain(`https://creativecommons.org/${license}/deed.ko`);
      expect(html).toContain('기사 현장 사진이 아닙니다');
    }
    expect(detail).toContain(`"image":"https://www.keepioo.com/images/news/${file}.webp"`);
  });
  it("새 주소의 목록과 상세에 사진과 출처·이용 조건을 함께 제공한다", async () => {
    const card = renderToStaticMarkup(<EditorialNewsCards articles={[automatic]} />);
    const detail = renderToStaticMarkup(await EditorialNewsDetail({ article: automatic }));
    for (const html of [card, detail]) {
      expect(html).toContain("tour-guide-");
      expect(html).toContain("Si Griffiths");
      expect(html).toContain("by-sa/3.0/deed.ko");
      expect(html).toContain("기사 현장 사진이 아닙니다");
    }
    expect(detail).toContain('"image":"https://www.keepioo.com/images/news/tour-guide.webp"');
    expect(detail).toContain("키피오 발행·확인일");
    expect(detail).not.toContain("키피오 발행·검수일");
  });
  it("상세의 해상도 선언은 실제 사진 크기와 일치한다", async () => {
    for (const url of EDITORIAL_PHOTO_URLS) {
      const actual = await sharp(`public${url}`).metadata();
      expect(actual.width).toBeGreaterThanOrEqual(640);
      for (const suffix of ["-480", "-640"]) {
        const variant = await sharp(`public${url.replace('.webp', `${suffix}.webp`)}`).metadata();
        expect(variant.width).toBe(Number(suffix.slice(1)));
      }
    }
    for (const photo of [...Object.values(NEWS_TOPIC_PHOTOS),
      getEditorialNewsPhoto(EDITORIAL_NEWS[0])!, getEditorialNewsPhoto({ slug: "finance", title: "신용 회복" })!]) {
      const actual = await sharp(`public${photo.url}`).metadata();
      expect({ width: photo.width, height: photo.height }).toEqual({ width: actual.width, height: actual.height });
    }
  });
  it("금융 제목과 기존 지정 사진을 구분하고 모든 크기 파일을 제공한다", () => {
    const finance = getEditorialNewsPhoto({ slug: "new-finance", title: "소상공인 대출 조건" });
    expect(finance?.url).toBe("/images/news/calculator.webp");
    expect(getEditorialNewsPhoto(EDITORIAL_NEWS[0])?.author).toBe("Ulrich Lange");
    for (const article of [automatic, EDITORIAL_NEWS[0], { slug: "finance", title: "신용 회복" }]) {
      const photo = getEditorialNewsPhoto(article)!;
      expect(safeNewsThumbnailUrl(photo.url)).toBe(photo.url);
      expect(safeNewsThumbnailUrl(photo.url, "external.example")).toBeNull();
      for (const suffix of ["", "-480", "-640"]) {
        expect(existsSync(`public${photo.url.replace(".webp", `${suffix}.webp`)}`)).toBe(true);
      }
    }
    expect(safeNewsThumbnailUrl("/images/news/unknown.webp")).toBeNull();
  });
  it("공개 기사 여섯 개에는 서로 다른 관련 사진을 지정한다", () => {
    const ids = ['148972905', '148972990', '148972997', '148973033', '148973136', '148973211'];
    const photos = ids.map(id => getEditorialNewsPhoto({ slug: `policy-brief-${id}`, title: '공식 기사' }));
    expect(new Set(photos.map(photo => photo?.url)).size).toBe(6);
    for (const photo of photos) {
      expect(photo?.caption).toContain('자료사진');
      expect(photo?.author).toBeTruthy();
      expect(photo?.sourceUrl).toMatch(/^https:\/\/commons.wikimedia.org\/wiki\/File:/);
      expect(photo?.licenseUrl).toMatch(/^https:\/\//);
      expect(safeNewsThumbnailUrl(photo?.url)).toBe(photo?.url);
    }
  });
  it.each([
    ['코로나19 국가예방접종 안내', 'vaccination'], ['쉬운 우리말 사용 안내', 'hangul'],
    ['어린이집 입소 신청', 'child-blocks'], ['유치원 모집 안내', 'child-blocks'],
    ['공공주택 공급', 'housing-apartments'], ['주택 입주자 모집', 'housing-apartments'],
    ['공급 예정 주택 안내', 'housing-apartments'],
    ['동물보호의 날 체험', 'dog'], ['청와대 사랑채 전시', 'sarangchae'],
    ['농촌 여행상품 확인', 'rural-trip'], ['관광산업 취업 지원', 'tour-guide'],
  ])("새 기사는 제목 주제에 맞는 자료사진을 고른다: %s", (title, file) => {
    expect(getEditorialNewsPhoto({ slug: '새-기사', title })?.url).toBe(`/images/news/${file}.webp`);
  });
  it("관련 사진이 없는 기사는 서울 사진으로 채우지 않는다", async () => {
    const unrelated = { ...automatic, slug: 'unknown-topic', title: '정책 전달 체계 개편 안내' };
    expect(getEditorialNewsPhoto(unrelated)).toBeNull();
    const card = renderToStaticMarkup(<EditorialNewsCards articles={[unrelated]} />);
    const detail = renderToStaticMarkup(await EditorialNewsDetail({ article: unrelated }));
    expect(card + detail).not.toContain('seoul-city');
    expect(detail).not.toContain('"image":');
    expect(detail).toContain('공식 기사에서 현장 사진 보기');
  });
  it("공식 사진 전용 기사는 별도 자료사진 표시 승인이 있을 때만 지정 사진을 쓴다", () => {
    expect(getEditorialNewsPhoto({ slug: 'unapproved-official', title: '관광 취업', photoPolicy: 'official-only' })).toBeNull();
    expect(getEditorialNewsPhoto({ ...automatic, photoPolicy: 'official-only' })?.url).toContain('tour-guide');
  });
});

it('코로나 피해 금융 기사는 백신 사진으로 분류하지 않는다', () => {
  expect(getEditorialNewsPhoto({ slug: 'covid-loan', title: '코로나 피해 소상공인 대출 신청 안내' })?.url).toBe('/images/news/calculator.webp');
});

it.each([
  ['148978205', '수도권 주택연금과 전월세 안심신탁 연계', 'pension-housing', '최광모'],
  ['148977410', '2009년생 청년 첫 연금보험료 지원 사전 신청 안내', 'first-pension', 'Reaedna'],
  ['148976475', '청년 경제·금융 강연회에서 프리랜서가 상담받은 비상금', 'finance-lecture', 'RaahilK'],
  ['148978010', '소형주택 공급 비중이 높은 정비사업, 공원·녹지 기준 완화안 입법예고', 'housing-park', 'Ox1997cow'],
  ['148976227', '서울 동자동 공공주택지구 지정…2150호 공급 계획과 기존 주민 이주 대책', 'seoul-station', 'Striker9498'],
  ['148974473', '경복궁 고결 첫 예식…마이 부부가 전한 무료 대관 범위와 야외 결혼식 준비', 'traditional-wedding', 'Matt and Nayoung Wilson'],
])('%s 목록과 상세에 같은 자료사진과 출처를 표시한다', async (id, title, file, author) => {
  const article = { ...automatic, slug: 'policy-brief-' + id, title };
  const photo = getEditorialNewsPhoto(article)!;
  expect(photo.url).toBe('/images/news/' + file + '.webp');
  expect(getEditorialNewsPhoto({ ...article, title: '금융 정책' })).toBeNull();
  expect(getEditorialNewsPhoto({ ...article, photoPolicy: 'official-only' })).toBeNull();
  const card = renderToStaticMarkup(<EditorialNewsCards articles={[{ ...article, sections: [] }]} />);
  const detail = renderToStaticMarkup(await EditorialNewsDetail({ article }));
  for (const html of [card, detail]) {
    for (const value of [file + '-', author, '자료사진', photo.sourceUrl, photo.licenseUrl]) expect(html).toContain(value);
  }
});
