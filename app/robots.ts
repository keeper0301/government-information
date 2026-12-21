import type { MetadataRoute } from "next";
import { SEARCH_REVIEW_MODE } from "@/lib/search-review-mode";
import { getCanonicalSiteUrl } from "@/lib/site-url";

// robots.txt — 검색엔진 봇별 명시 Allow.
// 한국 검색 점유율 1위 네이버는 Yeti (모바일은 Yeti-Mobile) 사용.
// User-Agent 별 그룹은 `*` 규칙을 합치지 않습니다. 이름 있는 봇에 Allow만 두면
// AdsBot·Mediapartners가 관리자·검색·계정 경로까지 읽습니다.
const privateDisallow = [
  "/api/",
  "/auth/",
  "/admin/",
  "/login",
  "/signup",
  "/checkout",
  "/mypage",
  ...(SEARCH_REVIEW_MODE ? ["/search", "/compare"] : []),
];

const namedCrawlers = [
  "Yeti",
  "Yeti-Mobile",
  "NaverBot",
  "Daum",
  "Daumoa",
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "Claude-Web",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Bytespider",
  // AdSense 봇. 광고 품질 검수는 공개 콘텐츠 경로만 보면 됩니다.
  "Mediapartners-Google",
  "AdsBot-Google",
  "AdsBot-Google-Mobile",
] as const;

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getCanonicalSiteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: privateDisallow,
      },
      ...namedCrawlers.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: privateDisallow,
      })),
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
