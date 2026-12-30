import { listProof, publicationIssue, PUBLIC_REVIEW } from './list-proof';
import { createAdminClient } from '@/lib/supabase/admin';
import type { EditorialNews } from '@/lib/editorial-news-data';
import { generateVerifiedNews } from './generate';
import { readOfficialNews } from './source';
import { officialNewsId } from './validation';
import { classifyEditorialNews } from './classification';
import { NewsDraftError } from './errors';
import { relatedNewsGuide, officialNewsActions } from './reader-context';
import { checkNewsPhoto } from './photo-check';
import { holdReason, reviewSummary, type NewsAttempt } from './run-log';
import { sharedNewsFailure } from './queue-status';

interface Candidate {
  id: string; source_id: string; title: string; source_url: string; published_at: string;
  updated_at: string | null; ministry: string | null; benefit_tags: string[] | null; lease_token: string;
}

// 만료 전 재검수를 포함해 회차당 6건, 하루 한도는 저장소에서 함께 확인합니다.
const candidatesPerRun = 6;
const publicationDate = (time: string) => new Date(time).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });

// 한 글이 실패해도 다음 후보를 처리합니다. 시간·한도·중복은 저장소와 함께 제한합니다.
export async function runNewsPublication(mode: 'regular' | 'expiry' = 'regular') {
  if (!process.env.GEMINI_API_KEY?.trim()) throw new Error('뉴스 작성 도구 설정이 없습니다.');
  const admin = createAdminClient();
  const screen = mode === 'expiry' ? 'screen_expiring_editorial_news' : 'screen_editorial_news';
  const result = { mode, attempts: [] as NewsAttempt[], shortSources: [] as string[], attempted: 0, published: 0, held: 0, conflicts: 0, slugs: [] as string[], stopReason: 'candidate_limit' };
  const started = Date.now();
  try {
    // 작성·재작성·검사 최대 90초와 원문 재확인 시간을 마지막 후보에도 남깁니다.
    // 짧은 글이나 경합이 많아도 후보 한 자리당 평균 세 번까지만 조회합니다.
    for (let scan = 0; scan < candidatesPerRun * 3 && result.attempted < candidatesPerRun && Date.now() - started < 100000; scan++) {
      // 외부 원문을 읽을 때는 예약과 잠금을 잡지 않습니다. 짧은 글은 검수 한도에서 제외합니다.
      const preview = await admin.rpc(screen, { p_mode: 'preview' });
      if (preview.error) throw new Error('뉴스 후보를 읽지 못했습니다.');
      if (!preview.data) { result.stopReason = 'unknown'; break; }
      if (preview.data.stopReason) { result.stopReason = preview.data.stopReason; break; }
      const candidate = preview.data;
      let source, readFailure: unknown;
      try {
        if (officialNewsId(candidate.source_url) !== candidate.source_id) throw new Error('수집 번호와 원문 번호가 다릅니다.');
        source = await readOfficialNews(candidate.source_url, candidate.title, publicationDate(candidate.published_at));
      } catch (error) {
        readFailure = error;
      }
      const short = readFailure instanceof Error && readFailure.message === '공식 기사 본문이 700자 미만입니다.';
      const claim = await admin.rpc(screen, { p_mode: short ? 'short' : 'claim', p_seen: candidate });
      if (claim.error || !claim.data) throw new Error('뉴스 후보 확인 결과를 저장하지 못했습니다.');
      if (claim.data.stopReason) { result.stopReason = claim.data.stopReason; break; }
      if (claim.data.changed) continue;
      if (short) {
        if (!claim.data.skipped) throw new Error('짧은 기사 제외를 확인하지 못했습니다.');
        result.shortSources.push(candidate.source_id);
        continue;
      }
      const item = claim.data as Candidate;
      if (!item.lease_token || item.id !== candidate.id || item.source_id !== candidate.source_id)
        throw new Error('예약한 기사 정보가 다릅니다.');
      const attempt: NewsAttempt = { sourceId: item.source_id, attemptedAt: new Date().toISOString(), stage: 'source', status: 'interrupted' };
      result.attempts.push(attempt);
      result.attempted++;
      let completedEvidence: Record<string, unknown> | null = null;
      try {
        if (!source) throw readFailure ?? new Error('기사 본문을 확인하지 못했습니다.');
        if (source.publishedAt !== publicationDate(item.published_at)) throw new Error('수집 날짜와 공식 발표 날짜가 다릅니다.');
        // 원문 기준으로 먼저 걸러내되 완성된 제목·요약과 사진은 공개 직전에 다시 확인합니다.
        const slug = 'policy-brief-' + item.source_id;
        attempt.stage = 'preflight';
        const firstPhoto = await checkNewsPhoto({ slug, title: source.title, answer: source.body });
        const preflight = { sourceHash: source.hash, photo: firstPhoto };
        completedEvidence = { preflight };
        if (firstPhoto.status !== 'passed') throw new Error(firstPhoto.reason ?? '사진 사전 검사 실패');
        attempt.stage = 'generation';
        const draft = await generateVerifiedNews(source);
        attempt.review = reviewSummary(draft.reviewAudit);
        attempt.stage = 'recheck';
        completedEvidence = { preflight, body: source.body, sections: draft.sections, kind: draft.kind,
          editorialReview: draft.editorialReview, contentDepth: draft.contentDepth, reviewAudit: draft.reviewAudit };
        const current = await readOfficialNews(item.source_url, item.title);
        if (current.hash !== source.hash) throw new Error('작성 중 공식 원문이 변경됐습니다.');
        attempt.stage = 'article';
        const today = new Date().toISOString().slice(0, 10);
        const article: EditorialNews = {
          slug, title: draft.title,
          question: draft.question, answer: draft.answer, audience: draft.audience,
          sourceAgency: item.ministry || '대한민국 정책브리핑', sourceTitle: source.title,
          sourceUrl: source.url, sourcePublishedAt: source.publishedAt, checkedAt: today, updatedAt: today,
          sections: draft.sections.map(({ heading, paragraphs }) => ({ heading, paragraphs })), guideSlug: relatedNewsGuide(draft.title),
          additionalSources: officialNewsActions(draft.title, source.body, today),
          automaticPublication: { checkedAt: new Date().toISOString(), sourceHash: source.hash },
          classification: classifyEditorialNews(draft.title, source.body),
        };
        // 관련 자료사진과 이용 조건을 확인하지 못하면 사진 없는 글을 공개하지 않습니다.
        const issue = publicationIssue(article);
        if (issue) throw new Error(issue);
        attempt.stage = 'photo';
        const photo = await checkNewsPhoto(article);
        completedEvidence.photoReview = photo;
        if (photo.status !== 'passed') throw new Error(photo.reason ?? '자료사진 검사에서 보류했습니다.');
        attempt.stage = 'list';
        completedEvidence.listProof = listProof(article, draft.reviewAudit, photo);
        if (!completedEvidence.listProof) throw new Error('목록 반영에 필요한 본문 또는 사진 검수 기록이 부족합니다.');
        completedEvidence.publicReview = PUBLIC_REVIEW;
        attempt.stage = 'publish';
        // 검수 중 기한이 지난 글은 공개하지 않습니다.
        if (mode === 'expiry' && !(Date.parse(item.published_at) + 168 * 3600000 > Date.now()))
          throw new Error('재검수 중 원문 발표 후 7일이 지났습니다.');
        const saved = await admin.rpc('finish_editorial_news', { p_source_id: item.source_id, p_token: item.lease_token,
          p_article: article, p_hash: source.hash, p_evidence: completedEvidence, p_reason: null,
          p_title: item.title, p_url: item.source_url, p_updated_at: item.updated_at });
        if (saved.error) throw new Error('뉴스 공개 저장에 실패했습니다.');
        if (saved.data !== true) { attempt.status = 'conflict'; result.conflicts++; continue; }
        attempt.status = 'published';
        result.published++; result.slugs.push(article.slug);
        if (result.published === 3) { result.stopReason = 'daily_limit'; break; }
      } catch (error) {
        // 작성 단계의 보류 사유와 이미 마친 사전 검사를 함께 보존합니다.
        const evidence = error instanceof NewsDraftError
          ? (error.evidence && typeof error.evidence === 'object'
            ? { ...error.evidence, ...completedEvidence } : error.evidence)
          : completedEvidence;
        const sharedFailure = error instanceof NewsDraftError ? sharedNewsFailure(error.evidence) : null;
        attempt.reason = sharedFailure ?? holdReason(attempt.stage, error);
        if (evidence && typeof evidence === 'object' && 'reviewAudit' in evidence)
          attempt.review = reviewSummary(evidence.reviewAudit);
        const held = await admin.rpc('finish_editorial_news', { p_source_id: item.source_id, p_token: item.lease_token,
          p_article: null, p_hash: null, p_evidence: evidence,
          p_reason: error instanceof Error && !/API|OpenAI|fetch/i.test(error.message) ? error.message.slice(0, 180) : '작성 도구 또는 원문 읽기 실패',
          p_title: item.title, p_url: item.source_url, p_updated_at: item.updated_at });
        attempt.status = held.error || held.data !== true ? 'conflict' : 'held';
        if (attempt.status === 'conflict') result.conflicts++;
        else result.held++;
        // 공통 장애의 근거를 저장한 뒤 멈춰 나머지 후보를 불필요하게 예약하지 않습니다.
        if (sharedFailure) { result.stopReason = sharedFailure; break; }
      }
    }
  } catch {
    // 다음 후보에서 실패해도 이미 공개한 건수와 화면 갱신 주소는 보존합니다.
    result.stopReason = 'failed';
  }
  if (result.stopReason === 'candidate_limit' && result.attempted < candidatesPerRun && Date.now() - started >= 100000)
    result.stopReason = 'time_budget';
  return result;
}
