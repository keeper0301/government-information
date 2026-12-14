import { expect, it } from 'vitest';
import sharp from 'sharp';
import { getEditorialNewsPhoto, EDITORIAL_PHOTO_URLS } from '@/lib/editorial-news-images';

it.each([
  ['148977322', 'national-library'], ['148977382', 'school-gate'], ['148977156', 'busan-campus'],
  ['148976900', 'mobile-chat'], ['148977305', 'seoul-bus'], ['148976786', 'bukchon'], ['148977388', 'bulguksa'],
])('사진 보류 기사 %s의 출처와 화면별 사진 크기를 확인한다', async (id, name) => {
  const article = { slug: 'policy-brief-' + id, title: '다시 작성된 제목' };
  const photo = getEditorialNewsPhoto(article)!;
  expect(photo.url).toBe('/images/news/' + name + '.webp');
  expect(EDITORIAL_PHOTO_URLS).toContain(photo.url);
  expect(photo.caption).toContain('자료사진');
  expect(photo.author).toBeTruthy();
  expect(photo.sourceUrl).toMatch(/^https:/);
  expect(photo.licenseUrl).toMatch(/^https:/);
  expect(getEditorialNewsPhoto({ ...article, photoPolicy: 'official-only' })).toBeNull();
  for (const width of [photo.width, 480, 640]) {
    const path = width === photo.width ? photo.url : photo.url.replace('.webp', '-' + width + '.webp');
    expect(await sharp('public' + path).metadata()).toMatchObject({ width, format: 'webp' });
  }
});
