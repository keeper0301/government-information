#!/usr/bin/env node
// ============================================================
// AdSense 재심사 preflight — live public surface read-only 진단
// ============================================================

import { isReviewedNewsPage } from "./reviewed-news-check.mjs";
import { runGuideQualityAudit } from "./guide-quality-audit.mjs";

const BASE_URL = process.env.ADSENSE_REVIEW_BASE_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.keepioo.com";
const USER_AGENT = "keepioo-adsense-review-preflight/1.0";
const DISALLOWED_SITEMAP_PATHS = [
  "/blog",
  "/welfare",
  "/loan",
  "/calendar",
  "/recommend",
  "/popular",
  "/consult",
  "/alerts",
  "/pricing",
  "/eligibility",
];
const REVIEW_LINK_LEAK_PATHS = [
  "/news",
  "/blog",
  "/welfare",
  "/loan",
  "/calendar",
  "/recommend",
  "/popular",
  "/consult",
  "/alerts",
  "/pricing",
  "/eligibility",
  "/search",
  "/compare",
];
const RISKY_PHRASES = [
  "자동 수집",
  "매일 14편",
  "최근 정책 소식",
  "진행 중 지원 공고",
  "대량 상세 목록",
  "블로그 카테고리",
];
const STRICT_LINKS = process.env.ADSENSE_REVIEW_STRICT_LINKS === "1";
const PAGE_CHECKS = [
  { path: "/", robots: "index, follow", required: ["신청 판단"] },
  { path: "/about", robots: "index, follow", required: ["공식 출처", "대표 가이드", "편집·검수 기준"] },
  { path: "/guides", robots: "index, follow", required: ["대표 주제별 가이드"] },
  { path: "/help", robots: "index, follow", required: ["정기적으로 확인"] },
  { path: "/welfare", robots: "noindex, follow" },
  { path: "/loan", robots: "noindex, follow" },
  { path: "/blog", robots: "noindex, follow" },
  { path: "/news" },
  { path: "/privacy", robots: "index, follow", required: ["접속 기록"] },
  { path: "/terms", robots: "index, follow" },
  { path: "/contact", robots: "index, follow" },
  { path: "/editorial-policy", robots: "index, follow", required: ["편집 정책", "정정 요청"] },
  { path: "/source-policy", robots: "index, follow", required: ["주요 확인 출처", "공식"] },
  { path: "/correction-policy", robots: "index, follow", required: ["정정", "제보"] },
  { path: "/c/youth", robots: "index, follow" },
  { path: "/c/senior", robots: "index, follow" },
  { path: "/c/business", robots: "index, follow" },
  { path: "/c/housing", robots: "index, follow" },
];

async function fetchText(path) {
  const url = new URL(path, BASE_URL).toString();
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT } });
  const text = await response.text();
  return { url, status: response.status, text };
}

function extractRobots(html) {
  const match = html.match(/<meta[^>]+name=["']robots["'][^>]+content=["']([^"']+)["'][^>]*>/i);
  return match?.[1] ?? "";
}

function stripHtml(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractInternalLinks(html) {
  return [...html.matchAll(/href=["']([^"']+)["']/gi)]
    .map((m) => m[1])
    .filter((href) => href.startsWith("/"));
}

const failures = [];
const lines = [];

const sitemap = await fetchText("/sitemap.xml");
if (sitemap.status !== 200) failures.push(`sitemap HTTP ${sitemap.status}`);
const locs = [...sitemap.text.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
lines.push(`sitemap.loc_count=${locs.length}`);
function sitemapPath(url) {
  return new URL(url).pathname;
}
function isMassListingPath(pathname, family) {
  if (family === "/blog") return pathname === "/blog" || pathname.startsWith("/blog/category");
  if (family === "/welfare") return pathname === "/welfare" || pathname.startsWith("/welfare/age/") || pathname.startsWith("/welfare/region/");
  if (family === "/loan") return pathname === "/loan" || pathname.startsWith("/loan/age/") || pathname.startsWith("/loan/region/");
  return pathname === family || pathname.startsWith(`${family}/`);
}
for (const path of DISALLOWED_SITEMAP_PATHS) {
  const count = locs.filter((url) => isMassListingPath(sitemapPath(url), path)).length;
  lines.push(`sitemap.${path}=${count}`);
  if (count !== 0) failures.push(`sitemap includes ${path}: ${count}`);
}
for (const url of locs) {
  const name = sitemapPath(url);
  const reviewedDetail = (name.startsWith("/blog/") && !name.startsWith("/blog/category"))
    || /^\/welfare\/[^/]+$/.test(name)
    || /^\/loan\/[^/]+$/.test(name);
  if (!reviewedDetail) continue;
  const page = await fetchText(name);
  const robotsMeta = extractRobots(page.text);
  if (page.status !== 200 || robotsMeta.includes("noindex") || !robotsMeta.includes("index")) {
    failures.push(`검수되지 않은 상세가 사이트맵에 포함됨: ${name}`);
  }
}
lines.push(`sitemap./guides=${locs.filter((url) => new URL(url).pathname.startsWith("/guides")).length}`);
lines.push(`sitemap./c=${locs.filter((url) => new URL(url).pathname.startsWith("/c/")).length}`);
// 실제 검색 공개 상태와 검수 표시가 일치하는 뉴스 상세와 목록을 허용한다.
for (const url of locs.filter(url => new URL(url).pathname.startsWith('/news'))) {
  const path = new URL(url).pathname;
  const news = await fetchText(path);
  if (news.status !== 200 || !isReviewedNewsPage(path, news.text)) {
    failures.push(`뉴스 공개·확인 표시 또는 검색 설정 점검 실패: ${path}`);
  }
}

const robots = await fetchText("/robots.txt");
if (robots.status !== 200) failures.push(`robots.txt HTTP ${robots.status}`);
if (!robots.text.includes("Mediapartners-Google")) failures.push("robots.txt missing Mediapartners-Google");
lines.push(`robots.mediapartners=${robots.text.includes("Mediapartners-Google") ? "ok" : "missing"}`);

for (const check of PAGE_CHECKS) {
  const page = await fetchText(check.path);
  const text = stripHtml(page.text);
  const robotsMeta = extractRobots(page.text);
  lines.push(`${check.path}.http=${page.status}`);
  lines.push(`${check.path}.robots=${robotsMeta || "missing"}`);
  if (page.status !== 200) failures.push(`${check.path} HTTP ${page.status}`);
  if (check.path === '/news' && !robotsMeta.includes('noindex') && !isReviewedNewsPage(check.path, page.text)) failures.push('뉴스 목록의 공개 표시 점검 실패 (검수 품질은 별도 확인)');
  if (check.robots && robotsMeta !== check.robots) failures.push(`${check.path} robots expected ${check.robots}, got ${robotsMeta || "missing"}`);
  for (const phrase of RISKY_PHRASES) {
    if (text.includes(phrase)) failures.push(`${check.path} risky phrase: ${phrase}`);
  }
  const links = extractInternalLinks(page.text);
  for (const leakPath of REVIEW_LINK_LEAK_PATHS) {
    const count = links.filter((href) => {
      const pathOnly = href.split("?")[0];
      // 운영자 검수 뉴스 상세는 저가치 목록과 구분합니다. 자동 발행 주소는 그대로 누수로 봅니다.
      if (leakPath === "/news" && /^\/news\/(?!policy-brief-\d{9}(?:\/|$))[^/]+$/.test(pathOnly)) return false;
      return href === leakPath || href.startsWith(`${leakPath}/`) || href.startsWith(`${leakPath}?`);
    }).length;
    lines.push(`${check.path}.links.${leakPath}=${count}`);
    if (STRICT_LINKS && count > 0 && ["/", "/help", "/c/youth", "/c/senior", "/c/business", "/c/housing"].includes(check.path)) {
      failures.push(`${check.path} review link leak ${leakPath}: ${count}`);
    }
  }
  for (const required of check.required ?? []) {
    if (!text.includes(required)) failures.push(`${check.path} missing required phrase: ${required}`);
  }
}

const guideQuality = await runGuideQualityAudit({ baseUrl: BASE_URL });
lines.push(`guide_quality.guides=${guideQuality.guideCount}`);
lines.push(`guide_quality.fetched=${guideQuality.fetched}`);
lines.push(`guide_quality.passed=${guideQuality.passed}`);
lines.push(`guide_quality.issues=${guideQuality.issueCount}`);
for (const [key, count] of Object.entries(guideQuality.missingCounts)) {
  lines.push(`guide_quality.missing.${key}=${count}`);
}
for (const row of guideQuality.results.filter((row) => row.missing.length > 0).slice(0, 10)) {
  lines.push(`guide_quality.issue.${row.path}=${row.missing.join("|")}`);
}
if (guideQuality.status !== "ok") {
  for (const failure of guideQuality.failures) failures.push(`guide quality ${failure}`);
}
if (guideQuality.issueCount > 0) failures.push(`guide quality issues: ${guideQuality.issueCount}`);

console.log("AdSense review preflight");
console.log(`base=${BASE_URL}`);
for (const line of lines) console.log(line);
if (failures.length > 0) {
  console.log("status=fail");
  for (const failure of failures) console.log(`FAIL ${failure}`);
  process.exit(1);
}
console.log("status=ok");
