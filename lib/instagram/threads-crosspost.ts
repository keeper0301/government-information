// ============================================================
// Fail-safe Threads cross-post for card news
// ============================================================
// Publishes to @keeper.punch and @keepioo_official only when the
// dedicated env vars are set. Missing tokens or API errors never
// change the Instagram publish result.
// ============================================================

import { publishThreadsPost, type SnsResult } from "@/lib/sns/threads";
import { buildCardnewsThreadsText, type CardnewsCopyInput } from "./cardnews-copy";
import { assertNoPhotoCredit } from "./cardnews-prompt";

export type ThreadsCrosspostAccount = "keeper.punch" | "keepioo_official";

export type ThreadsCrosspostResult = {
  account: ThreadsCrosspostAccount;
  ok: boolean;
  skipped?: boolean;
  id?: string;
  warning?: string;
};

export type ThreadsCrosspostInput = CardnewsCopyInput & {
  imageUrls?: string[];
};

const ACCOUNTS: Array<{
  account: ThreadsCrosspostAccount;
  tokenEnv: "THREADS_KEEPER_PUNCH_TOKEN" | "THREADS_KEEPIOO_TOKEN";
  userEnv: "THREADS_KEEPER_PUNCH_USER_ID" | "THREADS_KEEPIOO_USER_ID";
}> = [
  {
    account: "keeper.punch",
    tokenEnv: "THREADS_KEEPER_PUNCH_TOKEN",
    userEnv: "THREADS_KEEPER_PUNCH_USER_ID",
  },
  {
    account: "keepioo_official",
    tokenEnv: "THREADS_KEEPIOO_TOKEN",
    userEnv: "THREADS_KEEPIOO_USER_ID",
  },
];

const THREADS_API_BASE = "https://graph.threads.net/v1.0";
const FETCH_TIMEOUT_MS = 15_000;
const CONTAINER_TIMEOUT_MS = 20_000;
const CONTAINER_POLL_MS = 2_000;

export function listConfiguredThreadsAccounts(): ThreadsCrosspostAccount[] {
  return ACCOUNTS.filter((row) => process.env[row.tokenEnv] && process.env[row.userEnv]).map((row) => row.account);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postForm(url: string, params: URLSearchParams): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (error) {
    return { ok: false, reason: `network:${(error as Error).message.slice(0, 80)}` };
  }
  const body = await response.text().catch(() => "");
  if (!response.ok) return { ok: false, reason: `http_${response.status}:${body.slice(0, 120)}` };
  try {
    const parsed = JSON.parse(body) as { id?: string };
    if (!parsed.id) return { ok: false, reason: "missing_id" };
    return { ok: true, id: parsed.id };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}

async function waitForContainer(containerId: string, token: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const url = `${THREADS_API_BASE}/${encodeURIComponent(containerId)}?fields=status,error_message&access_token=${encodeURIComponent(token)}`;
  const start = Date.now();
  while (Date.now() - start < CONTAINER_TIMEOUT_MS) {
    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    } catch (error) {
      return { ok: false, reason: `status_network:${(error as Error).message.slice(0, 80)}` };
    }
    const body = await response.text().catch(() => "");
    if (!response.ok) return { ok: false, reason: `status_http_${response.status}:${body.slice(0, 80)}` };
    try {
      const parsed = JSON.parse(body) as { status?: string; error_message?: string };
      if (parsed.status === "FINISHED" || parsed.status === "PUBLISHED") return { ok: true };
      if (parsed.status === "ERROR" || parsed.status === "EXPIRED") {
        return { ok: false, reason: `container_${parsed.status}:${(parsed.error_message ?? "").slice(0, 80)}` };
      }
    } catch {
      return { ok: false, reason: "status_invalid_json" };
    }
    await sleep(CONTAINER_POLL_MS);
  }
  return { ok: false, reason: "container_timeout" };
}

async function publishCarousel(input: {
  userId: string;
  token: string;
  imageUrls: string[];
  text: string;
}): Promise<SnsResult> {
  const childIds: string[] = [];
  for (const imageUrl of input.imageUrls.slice(0, 10)) {
    const created = await postForm(
      `${THREADS_API_BASE}/${encodeURIComponent(input.userId)}/threads`,
      new URLSearchParams({
        media_type: "IMAGE",
        image_url: imageUrl,
        is_carousel_item: "true",
        access_token: input.token,
      }),
    );
    if (!created.ok) return { ok: false, reason: created.reason };
    childIds.push(created.id);
  }
  for (const childId of childIds) {
    const ready = await waitForContainer(childId, input.token);
    if (!ready.ok) return { ok: false, reason: ready.reason };
  }
  const carousel = await postForm(
    `${THREADS_API_BASE}/${encodeURIComponent(input.userId)}/threads`,
    new URLSearchParams({
      media_type: "CAROUSEL",
      children: childIds.join(","),
      text: input.text.slice(0, 500),
      access_token: input.token,
    }),
  );
  if (!carousel.ok) return { ok: false, reason: carousel.reason };
  const carouselReady = await waitForContainer(carousel.id, input.token);
  if (!carouselReady.ok) return { ok: false, reason: carouselReady.reason };
  const published = await postForm(
    `${THREADS_API_BASE}/${encodeURIComponent(input.userId)}/threads_publish`,
    new URLSearchParams({
      creation_id: carousel.id,
      access_token: input.token,
    }),
  );
  if (!published.ok) return { ok: false, reason: published.reason };
  return { ok: true, id: published.id };
}

export async function crosspostCardnewsToThreads(
  input: ThreadsCrosspostInput,
): Promise<ThreadsCrosspostResult[]> {
  const text = buildCardnewsThreadsText(input);
  assertNoPhotoCredit(text, "threads-crosspost");
  const imageUrls = (input.imageUrls ?? []).filter((url) => url.trim().length > 0);

  const results: ThreadsCrosspostResult[] = [];
  for (const row of ACCOUNTS) {
    const token = process.env[row.tokenEnv];
    const userId = process.env[row.userEnv];
    if (!token || !userId) {
      results.push({
        account: row.account,
        ok: false,
        skipped: true,
        warning: "threads_credentials_unset",
      });
      continue;
    }
    try {
      const published: SnsResult = imageUrls.length >= 2
        ? await publishCarousel({ userId, token, imageUrls, text })
        : await publishThreadsPost({
          text,
          userId,
          accessToken: token,
          skipAutoPublishFlag: true,
          skipSubstanceCheck: true,
        });
      if (published.ok) {
        results.push({ account: row.account, ok: true, id: published.id });
      } else {
        results.push({
          account: row.account,
          ok: false,
          warning: published.reason.slice(0, 180),
        });
      }
    } catch (error) {
      results.push({
        account: row.account,
        ok: false,
        warning: error instanceof Error ? error.message.slice(0, 180) : "threads_crosspost_failed",
      });
    }
  }
  return results;
}
