// ============================================================
// Fail-safe Threads carousel publish after Instagram success
// ============================================================
// Missing credentials or API errors never fail the Instagram result.
// ============================================================

const THREADS_API_BASE = "https://graph.threads.net/v1.0";
const THREADS_LIMIT = 500;
const FETCH_TIMEOUT_MS = 15_000;
const CONTAINER_TIMEOUT_MS = 20_000;
const CONTAINER_POLL_MS = 2_000;

export type ThreadsAccountResult = {
  account: "keeper.punch" | "keepioo_official";
  status: "ok" | "skipped" | "error";
  reason?: string;
  id?: string;
};

export type ThreadsPublishResults = {
  keeperPunch: ThreadsAccountResult;
  keepioo: ThreadsAccountResult;
};

type ThreadsCreds = { userId: string; token: string };

function readCreds(userKeys: string[], tokenKeys: string[]): ThreadsCreds | null {
  const userId = userKeys.map((key) => process.env[key]?.trim()).find(Boolean);
  const token = tokenKeys.map((key) => process.env[key]?.trim()).find(Boolean);
  if (!userId || !token) return null;
  return { userId, token };
}

export function resolveCardnewsThreadsAccounts(): {
  keeperPunch: ThreadsCreds | null;
  keepioo: ThreadsCreds | null;
} {
  return {
    keeperPunch: readCreds(
      ["THREADS_KEEPER_PUNCH_USER_ID", "KEEPER_PUNCH_THREADS_USER_ID"],
      ["THREADS_KEEPER_PUNCH_TOKEN", "KEEPER_PUNCH_THREADS_ACCESS_TOKEN"],
    ),
    keepioo: readCreds(
      ["THREADS_KEEPIOO_USER_ID", "THREADS_USER_ID"],
      ["THREADS_KEEPIOO_TOKEN", "THREADS_ACCESS_TOKEN"],
    ),
  };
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

async function publishOneCarousel(input: {
  account: ThreadsAccountResult["account"];
  creds: ThreadsCreds | null;
  imageUrls: string[];
  text: string;
}): Promise<ThreadsAccountResult> {
  if (!input.creds) {
    return { account: input.account, status: "skipped", reason: "missing_credentials" };
  }
  if (input.imageUrls.length < 2) {
    return { account: input.account, status: "error", reason: "need_carousel_images" };
  }

  const childIds: string[] = [];
  for (const imageUrl of input.imageUrls.slice(0, 10)) {
    const created = await postForm(
      `${THREADS_API_BASE}/${encodeURIComponent(input.creds.userId)}/threads`,
      new URLSearchParams({
        media_type: "IMAGE",
        image_url: imageUrl,
        is_carousel_item: "true",
        access_token: input.creds.token,
      }),
    );
    if (!created.ok) return { account: input.account, status: "error", reason: created.reason };
    childIds.push(created.id);
  }

  for (const childId of childIds) {
    const ready = await waitForContainer(childId, input.creds.token);
    if (!ready.ok) return { account: input.account, status: "error", reason: ready.reason };
  }

  const carousel = await postForm(
    `${THREADS_API_BASE}/${encodeURIComponent(input.creds.userId)}/threads`,
    new URLSearchParams({
      media_type: "CAROUSEL",
      children: childIds.join(","),
      text: input.text.slice(0, THREADS_LIMIT),
      access_token: input.creds.token,
    }),
  );
  if (!carousel.ok) return { account: input.account, status: "error", reason: carousel.reason };

  const carouselReady = await waitForContainer(carousel.id, input.creds.token);
  if (!carouselReady.ok) return { account: input.account, status: "error", reason: carouselReady.reason };

  let published: { ok: true; id: string } | { ok: false; reason: string } = { ok: false, reason: "publish_not_attempted" };
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    published = await postForm(
      `${THREADS_API_BASE}/${encodeURIComponent(input.creds.userId)}/threads_publish`,
      new URLSearchParams({
        creation_id: carousel.id,
        access_token: input.creds.token,
      }),
    );
    if (published.ok) break;
    if (attempt < 3 && /requested resource does not exist/i.test(published.reason)) {
      await sleep(2_000 * attempt);
      continue;
    }
    return { account: input.account, status: "error", reason: published.reason };
  }
  if (!published.ok) return { account: input.account, status: "error", reason: published.reason };
  return { account: input.account, status: "ok", id: published.id };
}

export async function publishCardnewsThreads(input: {
  imageUrls: string[];
  text: string;
}): Promise<ThreadsPublishResults> {
  const accounts = resolveCardnewsThreadsAccounts();
  const [keeperPunch, keepioo] = await Promise.all([
    publishOneCarousel({
      account: "keeper.punch",
      creds: accounts.keeperPunch,
      imageUrls: input.imageUrls,
      text: input.text,
    }).catch((error: unknown) => ({
      account: "keeper.punch" as const,
      status: "error" as const,
      reason: error instanceof Error ? error.message.slice(0, 120) : "unknown",
    })),
    publishOneCarousel({
      account: "keepioo_official",
      creds: accounts.keepioo,
      imageUrls: input.imageUrls,
      text: input.text,
    }).catch((error: unknown) => ({
      account: "keepioo_official" as const,
      status: "error" as const,
      reason: error instanceof Error ? error.message.slice(0, 120) : "unknown",
    })),
  ]);
  return { keeperPunch, keepioo };
}
