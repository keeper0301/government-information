import { createHash } from 'node:crypto';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { getEditorialNewsPhoto } from '@/lib/editorial-news-images';
import { officialNewsId } from './validation';

// 저장소에서 객체의 키 순서가 달라져도 내용과 배열 순서는 그대로 비교합니다.
function fingerprint(article: EditorialNews, photo: string) {
  const normalized = JSON.stringify({ article, photo }, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
  return createHash('sha256').update(normalized).digest('hex');
}

type Audit = { status: string; events: { stage: string; attempt: number; status: string }[] };
type Photo = { status: string; url?: string; checks?: { path: string; valid: boolean; status: number | null }[] };

// 원문 재확인과 작성 검수가 끝난 뒤에만 발행 기록에 목록용 지문을 함께 저장합니다.
export function listProof(article: EditorialNews, audit: Audit | undefined, photo: Photo) {
  if (audit?.status !== 'passed' || !audit.events?.length || photo.status !== 'passed' || !photo.url) return null;
  const last = audit.events.at(-1)!.attempt;
  const events = audit.events.filter(event => event.attempt === last);
  const stages = ['generation', 'draft', 'sourceState', 'facts', 'quality', 'contentDepth'];
  if (events.some(event => event.status === 'held') || stages.some(stage =>
    events.filter(event => event.stage === stage).map(event => event.status).join() !== 'started,passed')) return null;
  const paths = ['', '-480', '-640'].map(size => photo.url!.replace('.webp', size + '.webp'));
  if (!paths.every(path => photo.checks?.some(c => c.path === path && c.valid && c.status === 200))) return null;
  return fingerprint(article, photo.url);
}

export function matchesProof(article: EditorialNews, proof: unknown) {
  if (typeof proof !== 'string' || !article.automaticPublication?.sourceHash ||
    article.slug !== 'policy-brief-' + officialNewsId(article.sourceUrl)) return false;
  const photo = getEditorialNewsPhoto(article);
  return !!photo && proof === fingerprint(article, photo.url);
}
