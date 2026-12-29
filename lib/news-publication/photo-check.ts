import type { EditorialNews } from '@/lib/editorial-news-data';
import { getEditorialNewsPhoto } from '@/lib/editorial-news-images';
import { publicNewsArticles } from './search';

type Photo = { url: string; sourceUrl: string };

// 파일명이 달라도 같은 원본을 썼다면 교체 대상으로 묶습니다.
function photoKeys(photo: Photo) {
  return [photo.url, photo.sourceUrl.split('#')[0]].filter(Boolean);
}

// 저장 당시의 사진 대신 교정과 비공개 처리가 반영된 현재 공개 목록을 비교합니다.
export async function publicPhotoIndex() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // 보조 검사 때문에 본문 검수나 공개 저장이 오래 대기하지 않도록 합니다.
    const articles = await Promise.race([
      publicNewsArticles(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 2000); }),
    ]);
    // 자동 기사 조회 실패 시 수동 편집 글만 반환될 수 있습니다.
    if (!articles?.some(article => /^policy-brief-\d{9}$/.test(article.slug))) return null;
    const titles = new Map<string, string>();
    const groups = new Map<string, Set<string>>();
    for (const article of articles) {
      const photo = getEditorialNewsPhoto(article);
      if (!photo || titles.has(article.slug)) continue;
      titles.set(article.slug, article.title);
      for (const key of photoKeys(photo)) {
        const group = groups.get(key) ?? new Set<string>();
        group.add(article.slug);
        groups.set(key, group);
      }
    }
    // 파일과 출처가 모두 일치하는 경우에도 같은 기사 묶음은 한 번만 표시합니다.
    const duplicates = new Map<string, string[]>();
    for (const group of groups.values()) {
      if (group.size > 1) duplicates.set(JSON.stringify([...group]), [...group]);
    }
    return { titles, groups, duplicates };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function duplicatePhotos(slug: string, photo: Photo) {
  const index = await publicPhotoIndex();
  if (!index) return null;
  const matches = new Set<string>();
  for (const key of photoKeys(photo)) {
    for (const other of index.groups.get(key) ?? []) if (other !== slug) matches.add(other);
  }
  return [...matches];
}

// 고정된 운영 호스트의 등록 자료사진만 확인합니다. 외부 주소나 리디렉션은 따라가지 않습니다.
type PhotoInput = Pick<EditorialNews, 'slug' | 'title' | 'photoPolicy'> & Partial<Pick<EditorialNews, 'answer'>>;
export async function checkNewsPhoto(article: PhotoInput) {
  const photo = getEditorialNewsPhoto(article);
  if (!photo) return { status: 'held' as const, reason: '주제에 맞는 허가된 자료사진이 없습니다.' };
  const base = { url: photo.url, sourceUrl: photo.sourceUrl, licenseUrl: photo.licenseUrl };
  const listArticle = { ...article, sections: [] };
  if (!/^\/images\/news\/[a-z0-9-]+\.webp$/.test(photo.url)
    || getEditorialNewsPhoto(listArticle)?.url !== photo.url)
    return { ...base, status: 'held' as const, reason: '목록과 상세의 사진 경로가 일치하지 않습니다.' };
  const paths = [photo.url, photo.url.replace('.webp', '-480.webp'), photo.url.replace('.webp', '-640.webp')];
  const comparison = duplicatePhotos(article.slug, photo);
  const checks = await Promise.all(paths.map(async path => {
    try {
      const response = await fetch(`https://www.keepioo.com${path}`, {
        method: 'HEAD', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
      });
      return { path, status: response.status, valid: response.ok && /^image\/webp(?:;|$)/i.test(response.headers.get('content-type') ?? '') };
    } catch { return { path, status: null, valid: false }; }
  }));
  // 중복은 교체 안내에만 사용하고 파일 검증 결과는 그대로 유지합니다.
  return { ...base, checkedAt: new Date().toISOString(), checks, duplicateSlugs: await comparison,
    status: checks.every(check => check.valid) ? 'passed' as const : 'held' as const,
    reason: checks.every(check => check.valid) ? null : '사진 파일 응답을 확인하지 못했습니다. 정상 응답 확인 후 다시 검사합니다.' };
}
