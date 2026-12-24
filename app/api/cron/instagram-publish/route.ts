// ============================================================
// 인스타 자동 발행 cron — 15분마다 1회 발행 대기 글 1건 처리
// ============================================================
// 발행 후보:
//   blog_posts.published_at IS NOT NULL          (실제 발행됨)
//   AND blog_posts.instagram_published_at IS NULL (아직 인스타 안 됨)
//   AND blog_posts.instagram_attempt_count < 3   (3회 실패 시 포기)
//
// 1 cron 1건만 처리 (Graph API rate limit 안전 마진 + 실패 시 다른 글로 전파 방지).
//
// vercel.json: { "path": "/api/cron/instagram-publish", "schedule": "*/15 * * * *" }
// 15분마다 1회 fire. 새 글 평균 발행 대기 ~7.5분.
// ============================================================

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publishCarousel } from "@/lib/instagram/publish";
import { loadValidToken } from "@/lib/instagram/oauth";
import { logAdminAction } from "@/lib/admin-actions";
import { assessExternalPublishQuality } from "@/lib/blog/quality-gate";
import { authorizeCronRequest } from "@/lib/cron-auth";
import { resolveInstagramCardHook } from "@/lib/instagram/card-hook";
import { CARDNEWS_CARD_INDEXES, cardnewsImagePath } from "@/lib/instagram/cardnews-version";
import { pickCardnewsPhotos, cardnewsPhotoFileNames } from "@/lib/instagram/cardnews-photos";
import { loadRecentPublishedPhotoFiles } from "@/lib/instagram/recent-photo-history";
import { assessInstagramCardQa } from "@/lib/instagram-card-qa";
import { assessInstagramPublishInterval } from "@/lib/instagram/publish-interval";
import { resolveCoverAbHook } from "@/lib/instagram/cover-ab";
import { crosspostCardnewsToThreads } from "@/lib/instagram/threads-crosspost";
import {
  findDuplicateInstagramTopic,
  loadInstagramTopicHistory,
  type InstagramTopicDuplicateMatch,
} from "@/lib/instagram-topic-dedupe";

export const dynamic = "force-dynamic";
// 2026-05-12: jitter (max 90s) + container polling (max 60s) + 5 Graph API
// 호출 + retry → 최대 ~180s. Vercel Pro 한도 300s.
// 2026-05-16: polling 60s → 120s + FINISHED 후 5s sleep — 첫 시도 fail 2건 fix.
//             최대 ~245s 까지 늘어남. Vercel 300s 한도 안전 마진 55s.
export const maxDuration = 300;

const DEFAULT_NEW_ACCOUNT_DAILY_CAP = 12;
const DEFAULT_ESTABLISHED_DAILY_CAP = 28;
const DEFAULT_HOOK_CTA_WEAK_FREEZE_CAP = 4;

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveDailyCap(isNewAccount: boolean): number {
  const fallback = isNewAccount ? DEFAULT_NEW_ACCOUNT_DAILY_CAP : DEFAULT_ESTABLISHED_DAILY_CAP;
  const envKey = isNewAccount
    ? "INSTAGRAM_NEW_ACCOUNT_DAILY_CAP"
    : "INSTAGRAM_ESTABLISHED_DAILY_CAP";
  const configuredCap = parsePositiveInt(process.env[envKey] ?? process.env.INSTAGRAM_DAILY_CAP, fallback);

  // hook_cta_weak 운영 원칙: 저장/공유/프로필 활동이 움직이기 전까지는 발행량으로
  // 해결하지 않는다. 기존 env cap 이 높게 남아 있어도 기본은 4/day 로 동결하고,
  // 명시적 운영 승인이 있을 때만 INSTAGRAM_ALLOW_VOLUME_EXPANSION=true 로 해제한다.
  if (process.env.INSTAGRAM_ALLOW_VOLUME_EXPANSION === "true") return configuredCap;
  const freezeCap = parsePositiveInt(
    process.env.INSTAGRAM_HOOK_CTA_WEAK_FREEZE_CAP,
    DEFAULT_HOOK_CTA_WEAK_FREEZE_CAP,
  );
  return Math.min(configuredCap, freezeCap);
}

type PublishCandidate = {
  id: string;
  slug: string;
  title: string;
  content: string;
  meta_description: string | null;
  category: string | null;
  tags: string[] | null;
  instagram_attempt_count: number | null;
  admin_review_required: boolean | null;
};

const DIVERSITY_PRIORITY_CATEGORIES = ["청년", "주거", "육아·가족", "노년", "학생·교육"];

function selectDiverseApprovedCandidate<T extends PublishCandidate>(approved: T[]): T | null {
  if (approved.length === 0) return null;
  const first = approved[0];
  if (first.category !== "소상공인") return first;
  return approved.find((candidate) => DIVERSITY_PRIORITY_CATEGORIES.includes(candidate.category ?? "")) ?? first;
}

type InstagramPublishStatus =
  | "disabled"
  | "outside_hours"
  | "not_configured"
  | "daily_cap_reached"
  | "quality_review_pending"
  | "no_pending"
  | "quality_gate_rejected"
  | "card_qa_rejected"
  | "interval_lock"
  | "interval_check_failed"
  | "skipped_duplicate_topic"
  | "ready";

function isDryRunRequest(request: Request): boolean {
  const url = new URL(request.url);
  return (
    url.searchParams.get("dry") === "1" ||
    url.searchParams.get("dryRun") === "1" ||
    url.searchParams.get("status") === "1"
  );
}

function isForcePublishNowRequest(request: Request): boolean {
  const url = new URL(request.url);
  return url.searchParams.get("force") === "1" || url.searchParams.get("publishNow") === "1";
}

function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.keepioo.com";
}

export async function GET(request: Request) {
  // cron secret 필수 검증 — 실제 인스타 발행 + Graph API 토큰 소모 cron 이라
  // CRON_SECRET 미설정 시 무인증 노출을 막기 위해 authorizeCronRequest(필수) 사용
  // (다른 발행성 cron 45개와 일관, 코드리뷰 P2).
  const denied = authorizeCronRequest(request);
  if (denied) return denied;
  const dryRun = isDryRunRequest(request);
  const forcePublishNow = !dryRun && isForcePublishNowRequest(request);

  // ━━━ 인스타 정지 예방 안전책 (2026-05-12 추가) ━━━

  // skip 사유 audit — outside_hours / daily_cap_reached / not_configured / disabled.
  // 사장님 매일 점검 시 "오늘 cron 가동했는데 왜 발행 안 됐지?" 진단 흔적.
  async function logSkip(reason: string, extra: Record<string, unknown>) {
    try {
      await logAdminAction({
        actorId: null,
        action: "instagram_publish_skipped",
        details: { reason, ...extra },
      });
    } catch {
      // audit 실패는 cron 본체 응답 유지 (운영 안전)
    }
  }

  function dryResponse(
    status: InstagramPublishStatus,
    extra: Record<string, unknown> = {},
  ) {
    return NextResponse.json({ dryRun: true, status, ...extra });
  }

  // 0) Kill switch — INSTAGRAM_CRON_DISABLED=true 면 즉시 skip
  //    rate limit·정지 위험 비상 정지 용. vercel.json schedule 안 건드리고
  //    env 만으로 켜고/끄기 (사장님 비개발자 운영 편의)
  if (process.env.INSTAGRAM_CRON_DISABLED === "true") {
    if (dryRun) return dryResponse("disabled");
    await logSkip("disabled", {});
    return NextResponse.json({
      status: "disabled",
      message:
        "INSTAGRAM_CRON_DISABLED=true — cron 일시 정지 중. 재가동: Vercel env 제거 + Redeploy",
    });
  }

  // 1) 시간대 제한 — KST 09~22 만 발행 (밤 시간 spam 의심 회피)
  //    INSTAGRAM_BYPASS_HOUR_CHECK=true 또는 인증된 force=1 요청이면 일시 우회
  //    (사장님 명시 승인 시범 발행용). dry-run 에서는 force 무시.
  const bypassHourCheck = process.env.INSTAGRAM_BYPASS_HOUR_CHECK === "true";
  const kstHour = (new Date().getUTCHours() + 9) % 24;
  if (!bypassHourCheck && !forcePublishNow && (kstHour < 9 || kstHour >= 22)) {
    if (dryRun) return dryResponse("outside_hours", { kstHour });
    await logSkip("outside_hours", { kstHour });
    return NextResponse.json({
      status: "outside_hours",
      kstHour,
      message: "KST 09~22 만 발행 (인스타 정지 예방)",
    });
  }
  if (forcePublishNow && (kstHour < 9 || kstHour >= 22)) {
    await logSkip("force_publish_now_bypass_hour_check", { kstHour });
  }

  // OAuth flow 미연결 시 graceful skip (instagram_oauth_tokens 빈 테이블 — cron 매 5분 audit 폭주 방지)
  // 만료 임박 token 은 loadValidToken 내부에서 자동 refresh.
  const admin = createAdminClient();
  const creds = await loadValidToken(admin);
  if (!creds) {
    if (dryRun) return dryResponse("not_configured");
    await logSkip("not_configured", {});
    return NextResponse.json({
      status: "not_configured",
      message:
        "instagram_oauth_tokens 비어있거나 모든 token 만료 — /admin/instagram 에서 OAuth 연결 필요",
    });
  }
  const igCreds = creds;

  // 모든 UPDATE 는 admin client 사용 (RLS 우회 — anon 으로 UPDATE 하면 row 0개
  // 영향이라 attempt_count 가 0 으로 영구 고정 → 3회 가드 무효화 + 무한 retry).
  // 2026-05-12 사고: 같은 글에 4번 시도하고도 카운트 안 올라간 사례 확인.

  // 2) 일 cap — KST 자정 이후 발행 카운트 + ramp-up
  //    KST 자정 = UTC 15:00 (전날 15:00 UTC ~ 오늘 15:00 UTC = KST 00:00 ~ 24:00)
  const nowUtc = new Date();
  const kstMidnight = new Date(nowUtc);
  kstMidnight.setUTCHours(15, 0, 0, 0);
  if (nowUtc.getUTCHours() < 15) {
    kstMidnight.setUTCDate(kstMidnight.getUTCDate() - 1);
  }

  // 첫 인스타 발행 — ramp-up 판정 기준
  const { data: firstPub } = await admin
    .from("blog_posts")
    .select("instagram_published_at")
    .not("instagram_published_at", "is", null)
    .order("instagram_published_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const isNewAccount =
    !firstPub?.instagram_published_at ||
    Date.now() - new Date(firstPub.instagram_published_at).getTime() <
      7 * 86_400_000;
  const dailyCap = resolveDailyCap(isNewAccount); // 기본: 첫 7일 12건/일, 이후 28건/일. env로 하향/상향 가능.

  const { count: todayCount } = await admin
    .from("blog_posts")
    .select("id", { count: "exact", head: true })
    .gte("instagram_published_at", kstMidnight.toISOString());

  const { data: latestPub } = await admin
    .from("blog_posts")
    .select("instagram_published_at")
    .not("instagram_published_at", "is", null)
    .order("instagram_published_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const interval = shouldSkipForPublishInterval({
    lastPublishedAt: latestPub?.instagram_published_at ?? null,
    force: forcePublishNow,
  });
  if (interval.skip) {
    const elapsedMinutes = interval.elapsedMs == null ? null : Math.round(interval.elapsedMs / 60_000);
    if (dryRun) {
      return dryResponse("publish_interval", {
        lastPublishedAt: latestPub?.instagram_published_at ?? null,
        elapsedMinutes,
        minIntervalMinutes: 35,
      });
    }
    await logSkip("publish_interval", {
      lastPublishedAt: latestPub?.instagram_published_at ?? null,
      elapsedMinutes,
      minIntervalMinutes: 35,
    });
    return NextResponse.json({
      status: "publish_interval",
      lastPublishedAt: latestPub?.instagram_published_at ?? null,
      elapsedMinutes,
      minIntervalMinutes: 35,
      message: "최근 인스타 발행 후 35분이 지나지 않아 자동 발행을 건너뜁니다",
    });
  }

  if ((todayCount ?? 0) >= dailyCap) {
    if (dryRun) {
      return dryResponse("daily_cap_reached", {
        todayCount,
        dailyCap,
        isNewAccount,
        kstMidnight: kstMidnight.toISOString(),
      });
    }
    await logSkip("daily_cap_reached", { todayCount, dailyCap, isNewAccount });
    return NextResponse.json({
      status: "daily_cap_reached",
      todayCount,
      dailyCap,
      isNewAccount,
      message: `오늘 발행 cap (${dailyCap}건) 도달 — 인스타 정지 예방`,
    });
  }

  async function readIntervalLock() {
    try {
      return await assessInstagramPublishInterval({
        admin,
        token: igCreds.token,
        userId: igCreds.userId,
      });
    } catch (error) {
      return {
        locked: true,
        lastPublishedAt: null,
        source: null,
        remainingMs: 0,
        liveLookup: "failed" as const,
        error: error instanceof Error ? error.message.slice(0, 180) : "interval_check_failed",
      };
    }
  }

  const intervalBeforeJitter = await readIntervalLock();
  if ("error" in intervalBeforeJitter && intervalBeforeJitter.error) {
    if (dryRun) return dryResponse("interval_check_failed", { error: intervalBeforeJitter.error });
    await logSkip("interval_check_failed", { error: intervalBeforeJitter.error });
    return NextResponse.json({
      status: "interval_check_failed",
      message: "최근 발행 시각을 확인하지 못해 중복 발행을 막기 위해 건너뜀",
    });
  }
  if (intervalBeforeJitter.locked) {
    const extra = {
      lastPublishedAt: intervalBeforeJitter.lastPublishedAt,
      source: intervalBeforeJitter.source,
      remainingMs: intervalBeforeJitter.remainingMs,
      liveLookup: intervalBeforeJitter.liveLookup,
    };
    if (dryRun) return dryResponse("interval_lock", extra);
    await logSkip("interval_lock", extra);
    return NextResponse.json({
      status: "interval_lock",
      ...extra,
      message: "최근 35분 이내 인스타 게시가 있어 연속 발행을 건너뜀",
    });
  }

  // 3) Jitter — random 0~90초 sleep (cron 정각 동시 호출 spike 회피, 봇 패턴 회피)
  // 인증된 publish-now 호출은 사용자 명시 즉시 발행이라 jitter 없이 실행한다.
  const jitterMs = dryRun || forcePublishNow ? 0 : Math.floor(Math.random() * 90_000);
  if (jitterMs > 0) {
    await new Promise((r) => setTimeout(r, jitterMs));
  }

  // 발행 대기 글 후보 최대 20건을 FIFO 로 가져온다.
  // 첫 글이 template_smell_detected 로 막혀도 뒤의 정상 후보까지 같이 본다.
  // 소상공인 후보가 과다한 경우 첫 approved 소상공인만 고집하지 않고
  // 청년·주거·육아·노년·교육 후보가 가까운 FIFO 안에 있으면 우선해 피드 쏠림을 완화한다.
  // 기존 1건 only 선택은 나쁜 후보 1개가 전체 Instagram 일반글 발행을 영구 정지시키는 병목이었다.
  const pendingPostRes = await admin
    .from("blog_posts")
    .select("id, slug, title, content, meta_description, category, tags, instagram_attempt_count, admin_review_required")
    .not("published_at", "is", null)
    .is("instagram_published_at", null)
    .eq("admin_review_required", false)
    .lt("instagram_attempt_count", 3)
    .order("published_at", { ascending: true })
    .limit(20);
  const pendingPosts = pendingPostRes.data ?? [];
  const queryErr = pendingPostRes.error;

  if (queryErr) {
    // 2026-05-14 — DB query 실패 분기 audit (cron 가시성 강화)
    await logSkip("query_failed", { error: queryErr.message.slice(0, 200) });
    return NextResponse.json(
      { error: "DB query 실패", detail: queryErr.message },
      { status: 500 },
    );
  }

  if (pendingPosts.length === 0) {
    const { count: blockedByQuality } = await admin
      .from("blog_posts")
      .select("id", { count: "exact", head: true })
      .not("published_at", "is", null)
      .is("instagram_published_at", null)
      .lt("instagram_attempt_count", 3)
      .or("admin_review_required.is.null,admin_review_required.eq.true");
    if ((blockedByQuality ?? 0) > 0) {
      if (dryRun) {
        return dryResponse("quality_review_pending", { blockedByQuality });
      }
      await logSkip("quality_review_pending", { blockedByQuality });
      return NextResponse.json({
        status: "quality_review_pending",
        blockedByQuality,
        message: "품질 검수 통과 전 글은 인스타 자동 발행하지 않음",
      });
    }
    if (dryRun) {
      const { count: exhaustedAttempts } = await admin
        .from("blog_posts")
        .select("id", { count: "exact", head: true })
        .not("published_at", "is", null)
        .is("instagram_published_at", null)
        .eq("admin_review_required", false)
        .gte("instagram_attempt_count", 3);
      return dryResponse("no_pending", { exhaustedAttempts: exhaustedAttempts ?? 0 });
    }
    // 2026-05-14 — no_pending 분기 audit (정상 가동 흔적 보장)
    await logSkip("no_pending", {});
    return NextResponse.json({ status: "no_pending", message: "발행 대기 글 없음" });
  }

  const rejectedCandidates: Array<{
    slug: string;
    reasons: string[];
  }> = [];
  const skippedDuplicateTopics: Array<{
    slug: string;
    matchedId: string;
    matchedTitle: string;
    matchedSource: InstagramTopicDuplicateMatch["matchedSource"];
    reason: InstagramTopicDuplicateMatch["reason"];
    similarity: number;
    overlappingTokens: string[];
  }> = [];
  const approvedCandidates: Array<{
    candidate: PublishCandidate;
    assessment: ReturnType<typeof assessExternalPublishQuality>;
  }> = [];
  let post: PublishCandidate = pendingPosts[0] as PublishCandidate;
  let qualityAssessment: ReturnType<typeof assessExternalPublishQuality> | null = null;

  const topicHistory = await loadInstagramTopicHistory({
    admin,
    token: igCreds.token,
    userId: igCreds.userId,
  });

  for (const candidate of pendingPosts as PublishCandidate[]) {
    const assessment = assessExternalPublishQuality(candidate);
    if (!assessment.approved) {
      if (!qualityAssessment) qualityAssessment = assessment;
      rejectedCandidates.push({ slug: candidate.slug, reasons: assessment.reasons });
      continue;
    }

    const duplicate = findDuplicateInstagramTopic(candidate, topicHistory.records);
    if (duplicate.duplicate) {
      skippedDuplicateTopics.push({
        slug: candidate.slug,
        matchedId: duplicate.matchedId,
        matchedTitle: duplicate.matchedTitle,
        matchedSource: duplicate.matchedSource,
        reason: duplicate.reason,
        similarity: Number(duplicate.similarity.toFixed(3)),
        overlappingTokens: duplicate.overlappingTokens.slice(0, 8),
      });
      continue;
    }

    approvedCandidates.push({ candidate, assessment });
    if (!qualityAssessment) qualityAssessment = assessment;
  }

  if (approvedCandidates.length === 0 && skippedDuplicateTopics.length > 0) {
    const skipped = skippedDuplicateTopics[0];
    if (dryRun) {
      return dryResponse("skipped_duplicate_topic", {
        slug: skipped.slug,
        skippedDuplicateTopics: skippedDuplicateTopics.slice(0, 8),
        liveLookup: topicHistory.liveLookup,
        scannedCandidates: pendingPosts.length,
      });
    }
    await logSkip("skipped_duplicate_topic", {
      slug: skipped.slug,
      skippedDuplicateTopics: skippedDuplicateTopics.slice(0, 8),
      liveLookup: topicHistory.liveLookup,
      scannedCandidates: pendingPosts.length,
    });
    return NextResponse.json({
      status: "skipped_duplicate_topic",
      slug: skipped.slug,
      skippedDuplicateTopics: skippedDuplicateTopics.slice(0, 8),
      scannedCandidates: pendingPosts.length,
    });
  }

  const selected = selectDiverseApprovedCandidate(approvedCandidates.map((row) => row.candidate));
  if (selected) {
    post = selected;
    qualityAssessment = approvedCandidates.find((row) => row.candidate.id === selected.id)?.assessment ?? qualityAssessment;
  }

  if (!qualityAssessment) qualityAssessment = assessExternalPublishQuality(post);

  if (!qualityAssessment.approved) {
    if (dryRun) {
      return dryResponse("quality_gate_rejected", {
        slug: post.slug,
        reasons: qualityAssessment.reasons,
        metrics: qualityAssessment.metrics,
        scannedCandidates: pendingPosts.length,
        rejectedCandidates,
      });
    }
    await logSkip("quality_gate_rejected", {
      slug: post.slug,
      scannedCandidates: pendingPosts.length,
      rejectedCandidates: rejectedCandidates.slice(0, 5),
    });
    return NextResponse.json({
      status: "quality_gate_rejected",
      slug: post.slug,
      scannedCandidates: pendingPosts.length,
    });
  }

  if (!dryRun && rejectedCandidates.length > 0) {
    await logSkip("quality_gate_rejected_candidates_skipped", {
      selectedSlug: post.slug,
      skippedCount: rejectedCandidates.length,
      rejectedCandidates: rejectedCandidates.slice(0, 5),
    });
  }

  if (!dryRun && skippedDuplicateTopics.length > 0) {
    await logSkip("skipped_duplicate_topic", {
      selectedSlug: post.slug,
      skippedCount: skippedDuplicateTopics.length,
      skippedDuplicateTopics: skippedDuplicateTopics.slice(0, 8),
      liveLookup: topicHistory.liveLookup,
    });
  }

  const qaRejected: Array<{ slug: string; reasons: string[]; details: string[] }> = [];
  let cardQa = assessInstagramCardQa({
    slug: post.slug,
    title: post.title,
    content: post.content,
    meta_description: post.meta_description,
    category: post.category,
    tags: post.tags,
    detailUrl: `${siteUrl()}/blog/${post.slug}`,
  });
  if (!cardQa.ok) {
    qaRejected.push({ slug: post.slug, reasons: cardQa.reasons, details: cardQa.details });
    const fallback = approvedCandidates
      .map((row) => row.candidate)
      .find((candidate) => {
        if (candidate.id === post.id) return false;
        const qa = assessInstagramCardQa({
          slug: candidate.slug,
          title: candidate.title,
          content: candidate.content,
          meta_description: candidate.meta_description,
          category: candidate.category,
          tags: candidate.tags,
          detailUrl: `${siteUrl()}/blog/${candidate.slug}`,
        });
        if (!qa.ok) {
          qaRejected.push({ slug: candidate.slug, reasons: qa.reasons, details: qa.details });
          return false;
        }
        post = candidate;
        qualityAssessment = approvedCandidates.find((row) => row.candidate.id === candidate.id)?.assessment ?? qualityAssessment;
        cardQa = qa;
        return true;
      });
    if (!fallback) {
      if (dryRun) {
        return dryResponse("card_qa_rejected", {
          slug: post.slug,
          reasons: cardQa.reasons,
          details: cardQa.details,
          qaRejected: qaRejected.slice(0, 5),
        });
      }
      await logSkip("card_qa_rejected", {
        slug: post.slug,
        reasons: cardQa.reasons,
        details: cardQa.details,
        qaRejected: qaRejected.slice(0, 5),
      });
      return NextResponse.json({
        status: "card_qa_rejected",
        slug: post.slug,
        reasons: cardQa.reasons,
      });
    }
  }

  // 최근 발행 글이 쓴 사진을 역산해 다음 글 커버·본문 카드가 같은 사진을 다시 쓰지 않게 한다.
  let recentPhotoFiles: string[] = [];
  try {
    recentPhotoFiles = await loadRecentPublishedPhotoFiles(admin, { excludeSlug: post.slug });
  } catch {
    recentPhotoFiles = [];
  }
  const plannedPhotos = pickCardnewsPhotos({
    title: post.title,
    category: post.category,
    slug: post.slug,
    recentPhotoFiles,
    count: 7,
  });
  const plannedPhotoFiles = cardnewsPhotoFileNames(plannedPhotos);

  // 카드 7장 public URL (api/instagram-card 가 만드는 1080×1350, cardnews-v2)
  const base = siteUrl();
  const qaRejected: Array<{ slug: string; reasons: string[] }> = [];
  const approvedQueue = [
    ...(selected ? [selected] : []),
    ...approvedCandidates.map((row) => row.candidate).filter((candidate) => candidate.id !== selected?.id),
  ];

  let recentPhotoFiles: string[] = [];
  let plannedPhotoFiles: string[] = [];
  let cardUrls: string[] = [];
  let cardHook = resolveInstagramCardHook({
    title: post.title,
    description: post.meta_description,
    category: post.category,
  });
  const coverAb = resolveCoverAbHook({
    slug: post.slug,
    title: post.title,
    description: post.meta_description,
    category: post.category,
  });

  if (dryRun) {
    return dryResponse("ready", {
      kstHour,
      todayCount: todayCount ?? 0,
      dailyCap,
      isNewAccount,
      candidate: {
        id: post.id,
        slug: post.slug,
        attempt_count: post.instagram_attempt_count ?? 0,
        admin_review_required: post.admin_review_required,
      },
      cardHook,
      coverVariant: coverAb.variant,
      coverHookLabel: coverAb.label,
      cardQa: { ok: cardQa.ok, reasons: cardQa.reasons },
      cardUrls,
      plannedPhotoFiles,
      recentPhotoFiles,
      skippedDuplicateTopics: skippedDuplicateTopics.slice(0, 8),
      liveLookup: topicHistory.liveLookup,
    });
  }

  const intervalBeforePublish = await readIntervalLock();
  if (("error" in intervalBeforePublish && intervalBeforePublish.error) || intervalBeforePublish.locked) {
    const reason = "error" in intervalBeforePublish && intervalBeforePublish.error
      ? "interval_check_failed"
      : "interval_lock";
    await logSkip(reason, {
      slug: post.slug,
      lastPublishedAt: intervalBeforePublish.lastPublishedAt,
      source: intervalBeforePublish.source,
      remainingMs: intervalBeforePublish.remainingMs,
      liveLookup: intervalBeforePublish.liveLookup,
    });
    return NextResponse.json({
      status: reason,
      slug: post.slug,
      lastPublishedAt: intervalBeforePublish.lastPublishedAt,
      remainingMs: intervalBeforePublish.remainingMs,
    });
  }

  // attempt_count 먼저 증가 (실패해도 무한 retry 방지)
  // .select() 로 실제 update 된 row 가져와서 검증 — row 0개 영향이면 audit.
  // 2026-05-12 사고: 8회 fail 후에도 attempt_count=0 — 진짜 원인 추적용.
  // attempt_count CAS 선점 — .eq(현재값) 조건부 update 로 두 실행(수동 트리거 + 정시
  // cron 등)이 같은 글을 동시에 게시하는 것을 막는다(멱등성). NOT NULL default 0 컬럼이라
  // .eq 매칭 안전. 0행이면 다른 실행이 이미 선점했거나 update 실패 → 중복 게시 방지로
  // 즉시 중단 (코드리뷰 P2 — 기존엔 0행이어도 게시 계속해 중복 위험).
  const currentAttempt = post.instagram_attempt_count ?? 0;
  const updateRes = await admin
    .from("blog_posts")
    .update({ instagram_attempt_count: currentAttempt + 1 })
    .eq("id", post.id)
    .eq("instagram_attempt_count", currentAttempt)
    .select("id, instagram_attempt_count");
  if (updateRes.error || !updateRes.data || updateRes.data.length === 0) {
    await logAdminAction({
      actorId: null,
      action: "instagram_attempt_count_update_failed",
      details: {
        post_id: post.id,
        slug: post.slug,
        expected: currentAttempt + 1,
        error: updateRes.error?.message ?? null,
        rows_affected: updateRes.data?.length ?? 0,
      },
    });
    await logSkip("attempt_claim_failed", { slug: post.slug });
    return NextResponse.json({ status: "attempt_claim_failed", slug: post.slug });
  }

  // 카드 endpoint cold start warmup (2026-05-14 review 정리)
  // Instagram 이 image_url fetch 시 cold start 응답 못 받으면 "Media ID is not available"
  // / container ERROR 사고 가능 (5/11~5/12 첫 발행 fail 추정 원인).
  // 7장 GET 으로 Pretendard font + HarfBuzz wasm + 사진 캐시를 활성화한다.
  try {
    await Promise.all(cardUrls.map((url) => fetch(url, { method: "GET", cache: "no-store" })));
  } catch {
    // warmup 실패는 무시 (best-effort — 발행 본체는 계속 진행)
  }

  // 발행 시도 (OAuth flow 로 발급받은 long-lived token 사용)
  const result = await publishCarousel(
    {
      title: post.title,
      meta_description: post.meta_description,
      category: post.category,
      tags: post.tags,
      content: post.content,
      slug: post.slug,
      detailUrl: `${base}/blog/${post.slug}`,
      cardUrls,
    },
    { token: igCreds.token, userId: igCreds.userId },
  );

  if (result.ok) {
    await admin
      .from("blog_posts")
      .update({
        instagram_published_at: new Date().toISOString(),
        instagram_media_id: result.mediaId,
        instagram_error: null,
      })
      .eq("id", post.id);

    let threadsResults: Awaited<ReturnType<typeof publishCardnewsThreads>> | { error: string };
    try {
      threadsResults = await publishCardnewsThreads({
        imageUrls: cardUrls,
        text: threadsText || caption,
      });
    } catch (error) {
      threadsResults = { error: error instanceof Error ? error.message.slice(0, 160) : "threads_publish_failed" };
    }

    await logAdminAction({
      actorId: null,
      action: "instagram_publish_success",
      details: {
        post_id: post.id,
        slug: post.slug,
        media_id: result.mediaId,
        permalink: result.permalink,
        cardHookType: cardHook.type,
        cardHookLabel: cardHook.label,
        coverVariant: coverAb.variant,
        coverHookLabel: coverAb.label,
        plannedPhotoFiles,
        threadsResults,
      },
    });

    let threadsCrosspost: Awaited<ReturnType<typeof crosspostCardnewsToThreads>> = [];
    try {
      threadsCrosspost = await crosspostCardnewsToThreads({
        title: post.title,
        meta_description: post.meta_description,
        category: post.category,
        tags: post.tags,
        content: post.content,
        slug: post.slug,
        detailUrl: `${base}/blog/${post.slug}`,
        imageUrls: cardUrls,
      });
      const warnings = threadsCrosspost.filter((row) => !row.ok && !row.skipped);
      if (warnings.length > 0) {
        console.warn("[instagram-publish] threads crosspost warning", warnings);
      }
      await logAdminAction({
        actorId: null,
        action: "instagram_threads_crosspost",
        details: {
          slug: post.slug,
          results: threadsCrosspost,
        },
      });
    } catch (error) {
      console.warn(
        "[instagram-publish] threads crosspost failed",
        error instanceof Error ? error.message.slice(0, 180) : "unknown",
      );
    }

    return NextResponse.json({
      status: "ok",
      mediaId: result.mediaId,
      permalink: result.permalink,
      slug: post.slug,
      coverVariant: coverAb.variant,
      threadsCrosspost,
    });
  }

  // 실패 — error 저장. 3회 실패 시 health-alert 가 자동 감지
  await admin
    .from("blog_posts")
    .update({ instagram_error: result.error.slice(0, 500) })
    .eq("id", post.id);

  await logAdminAction({
    actorId: null,
    action: "instagram_publish_fail",
    details: {
      post_id: post.id,
      slug: post.slug,
      error: result.error.slice(0, 200),
      attempt: (post.instagram_attempt_count ?? 0) + 1,
    },
  });

  return NextResponse.json(
    {
      status: "error",
      slug: post.slug,
      error: result.error,
      attempt: (post.instagram_attempt_count ?? 0) + 1,
    },
    { status: 500 },
  );
}
