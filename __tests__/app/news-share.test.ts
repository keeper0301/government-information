import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from 'vitest';
import { EDITORIAL_NEWS } from '@/lib/editorial-news-data';
import { getEditorialNewsPhoto } from '@/lib/editorial-news-images';

vi.mock('@/lib/news-publication/feed', () => ({
  loadPublishedNewsBySlug: async (slug: string) => EDITORIAL_NEWS.find(item => item.slug === slug),
}));

it('기사 공유 주소와 사진은 상세 화면과 일치한다', async () => {
  const { generateMetadata } = await import('@/app/news/[slug]/page');
  const article = EDITORIAL_NEWS.find(item => getEditorialNewsPhoto(item))!;
  const photo = getEditorialNewsPhoto(article)!;
  const metadata = await generateMetadata({ params: Promise.resolve({ slug: article.slug }) });
  const url = 'https://www.keepioo.com' + photo.url;
  expect(metadata.openGraph?.url).toBe('https://www.keepioo.com/news/' + article.slug);
  expect(metadata.openGraph?.images).toMatchObject([{ url, alt: photo.alt }]);
  expect(metadata.twitter?.images).toEqual([url]);
});

it("앱의 배너 검사에서 실제 기사 카드만 찾고 빈 목록은 제외한다", async () => {
  const { EditorialNewsIndex } = await import("@/components/news/editorial-news-pages");
  const java = readFileSync("android/app/src/main/java/com/keepioo/app/NewsListEligibility.java", "utf8");
  const selector = java.match(/querySelectorAll\('([^']+)'\)/)?.[1];
  expect(selector).toBeTruthy();
  const host = document.createElement("div");
  for (const q of ["", "없는기사000000"]) {
    host.innerHTML = renderToStaticMarkup(EditorialNewsIndex({ articles: [EDITORIAL_NEWS[0]], filters: { q } }));
    expect(host.querySelectorAll(selector!).length).toBe(q ? 0 : 1);
  }
});

it("기사의 목록 버튼은 앱에서도 직접 탭을 구분할 수 있는 일반 링크다", () => {
  const page = readFileSync("components/news/editorial-news-pages.tsx", "utf8");
  expect(page).toMatch(/<a href="\/news"[^>]*>정책뉴스 목록 →<\/a>/);
});
