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

export function listConfiguredThreadsAccounts(): ThreadsCrosspostAccount[] {
  return ACCOUNTS.filter((row) => process.env[row.tokenEnv] && process.env[row.userEnv]).map((row) => row.account);
}

export async function crosspostCardnewsToThreads(
  input: CardnewsCopyInput,
): Promise<ThreadsCrosspostResult[]> {
  const text = buildCardnewsThreadsText(input);
  assertNoPhotoCredit(text, "threads-crosspost");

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
      const published: SnsResult = await publishThreadsPost({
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
