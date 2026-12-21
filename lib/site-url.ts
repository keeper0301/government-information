/** 공개 사이트의 정식 호스트. apex(keepioo.com)는 www 로 307 이동합니다. */
export const CANONICAL_SITE_URL = "https://www.keepioo.com";

export function getCanonicalSiteUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!fromEnv) return CANONICAL_SITE_URL;
  try {
    const url = new URL(fromEnv);
    if (url.hostname === "keepioo.com") return CANONICAL_SITE_URL;
    return fromEnv.replace(/\/$/, "");
  } catch {
    return CANONICAL_SITE_URL;
  }
}
