import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import {
  buildContentSecurityPolicy,
  buildReportOnlyContentSecurityPolicy,
} from "./lib/security/csp";

const nextConfig: NextConfig = {
  // OG 이미지 라우트가 process.cwd() 로 폰트를 읽어 — 자동 추적 누락 대비
  outputFileTracingIncludes: {
    "/blog/[slug]/opengraph-image": ["./assets/Pretendard-Bold.woff"],
    "/api/instagram-card/[slug]/[index]": [
      "./assets/Pretendard-Bold.ttf",
      "./assets/Pretendard-Medium.ttf",
      "./assets/Pretendard-SemiBold.ttf",
      "./assets/Pretendard-ExtraBold.ttf",
      "./node_modules/harfbuzzjs/hb.wasm",
      "./node_modules/harfbuzzjs/hb.js",
      "./node_modules/harfbuzzjs/hbjs.js",
      "./node_modules/harfbuzzjs/index.js",
      "./node_modules/satori/**",
      "./public/images/news/housing-apartments.webp",
      "./public/images/news/bukchon.webp",
      "./public/images/news/seoul-city.webp",
      "./public/images/news/gongsanseong.webp",
      "./public/images/news/national-library.webp",
      "./public/images/news/busan-campus.webp",
      "./public/images/news/hangul.webp",
      "./public/images/news/hipass.webp",
      "./public/images/news/seoul-bus.webp",
      "./public/images/news/rural-trip.webp",
      "./public/images/news/deoksugung.webp",
      "./public/images/news/bulguksa.webp",
      "./public/images/news/sarangchae.webp",
      "./public/images/news/school-gate.webp",
      "./public/images/news/palace-museum.webp",
      "./public/images/news/jeju-bus.webp",
      "./public/images/news/korea-charter-buses.webp",
      "./public/images/news/korea-highway.webp",
      "./public/images/news/hallasan-crater.webp",
      "./public/images/news/jeju-yeondong.webp",
      "./public/images/news/jeju-yongmeori.webp",
      "./public/images/news/jeju-city-hall.webp",
      "./public/images/news/jeju-sinjeju.webp",
      "./public/images/news/jeju-stone-park.webp",
      "./public/images/news/daejeon-market-fabric.webp",
      "./public/images/news/daejeon-market-stall.webp",
      "./public/images/news/daejeon-market-hall.webp",
      "./public/images/news/daejeon-market-seafood.webp",
      "./public/images/news/daejeon-market-signs.webp",
      "./public/images/news/daejeon-market-aerial.webp",
      "./public/images/news/gwangjang-jeon.webp",
      "./public/images/news/gwangjang-market.webp",
      "./public/images/news/daejeon-expo-drum.webp",
      "./public/images/news/daejeon-expo-bridge.webp",
      "./public/images/news/seoul-coex.webp",
      "./public/images/news/busan-container.webp",
      "./public/images/news/busan-ferry.webp",
      "./public/images/news/busan-port.webp",
      "./public/images/news/korea-garden-path.webp",
      "./public/images/news/korea-coast-road.webp",
      "./public/images/news/korea-coast-road-2.webp",
      "./public/images/news/korea-coast-road-3.webp",
      "./public/images/news/daegu-chilseong-alley.webp",
      "./public/images/news/daegu-chilseong-night.webp",
      "./public/images/news/daegu-myeongdeok-market.webp",
      "./public/images/news/daegu-yangnyeong-market.webp",
      "./public/images/news/daegu-chimac-festival.webp",
      "./public/images/news/daegu-dongdaegu-night.webp",
      "./public/images/news/daegu-apsan-view.webp",
      "./public/images/news/busan-gukje-market.webp",
      "./public/images/news/busan-gukje-market-2.webp",
      "./public/images/news/busan-jagalchi.webp",
      "./public/images/news/busan-bexco-inside.webp",
      "./public/images/news/busan-gwangan-night.webp",
      "./public/images/news/gwangju-yangdong-market.webp",
      "./public/images/news/gwangju-station-taxi.webp",
      "./public/images/news/gwangju-skyline.webp",
      "./public/images/news/daejeon-night.webp",
      "./public/images/news/daejeon-hanbit-night.webp",
      "./public/images/news/daejeon-railway-market.webp",
      "./public/images/news/seoul-mangwon-market.webp",
      "./public/images/news/seoul-market-food.webp",
      "./public/images/news/seoul-insadong-lanterns.webp",
      "./public/images/news/korea-hanmi-factory.webp",
      "./public/images/news/korea-hanok-house.webp",
      "./public/images/news/goyang-kintex-station.webp",
      "./public/images/news/jeju-dongmun-market.webp",
      "./public/images/news/jeju-jungang-mall.webp",
    ],
    "/api/cron/instagram-reels-render": [
      "./assets/Pretendard-Bold.ttf",
      "./assets/Pretendard-Medium.ttf",
      "./assets/Pretendard-SemiBold.ttf",
      "./assets/Pretendard-ExtraBold.ttf",
      "./assets/Pretendard-Black.ttf",
      "./node_modules/ffmpeg-static/ffmpeg",
      "./node_modules/ffmpeg-static/**",
      "./node_modules/harfbuzzjs/hb.wasm",
      "./node_modules/harfbuzzjs/hb.js",
      "./node_modules/harfbuzzjs/hbjs.js",
      "./node_modules/harfbuzzjs/index.js",
      "./node_modules/satori/**",
      "./node_modules/ws/**",
      "./public/images/news/housing-apartments.webp",
      "./public/images/news/bukchon.webp",
      "./public/images/news/seoul-city.webp",
      "./public/images/news/hanbok.webp",
      "./public/images/news/dongnae.webp",
      "./public/images/news/gongsanseong.webp",
      "./public/images/news/national-library.webp",
      "./public/images/news/busan-campus.webp",
      "./public/images/news/hangul.webp",
      "./public/images/news/jeongeup-market.webp",
      "./public/images/news/hipass.webp",
      "./public/images/news/seoul-bus.webp",
      "./public/images/news/rural-trip.webp",
      "./public/images/news/deoksugung.webp",
      "./public/images/news/bulguksa.webp",
      "./public/images/news/sarangchae.webp",
      "./public/images/news/school-gate.webp",
      "./public/images/news/jeju-bus.webp",
      "./public/images/news/korea-charter-buses.webp",
      "./public/images/news/korea-highway.webp",
      "./public/images/news/hallasan-crater.webp",
      "./public/images/news/jeju-yeondong.webp",
      "./public/images/news/jeju-yongmeori.webp",
      "./public/images/news/jeju-city-hall.webp",
      "./public/images/news/jeju-sinjeju.webp",
      "./public/images/news/jeju-stone-park.webp",
      "./public/images/news/daejeon-market-fabric.webp",
      "./public/images/news/daejeon-market-stall.webp",
      "./public/images/news/daejeon-market-hall.webp",
      "./public/images/news/daejeon-market-seafood.webp",
      "./public/images/news/daejeon-market-signs.webp",
      "./public/images/news/daejeon-market-aerial.webp",
      "./public/images/news/gwangjang-jeon.webp",
      "./public/images/news/gwangjang-market.webp",
      "./public/images/news/daejeon-expo-drum.webp",
      "./public/images/news/daejeon-expo-bridge.webp",
      "./public/images/news/seoul-coex.webp",
      "./public/images/news/busan-container.webp",
      "./public/images/news/busan-ferry.webp",
      "./public/images/news/busan-port.webp",
      "./public/images/news/korea-garden-path.webp",
      "./public/images/news/korea-coast-road.webp",
      "./public/images/news/korea-coast-road-2.webp",
      "./public/images/news/korea-coast-road-3.webp",
      "./public/images/news/daegu-chilseong-alley.webp",
      "./public/images/news/daegu-chilseong-night.webp",
      "./public/images/news/daegu-myeongdeok-market.webp",
      "./public/images/news/daegu-yangnyeong-market.webp",
      "./public/images/news/daegu-chimac-festival.webp",
      "./public/images/news/daegu-dongdaegu-night.webp",
      "./public/images/news/daegu-apsan-view.webp",
      "./public/images/news/busan-gukje-market.webp",
      "./public/images/news/busan-gukje-market-2.webp",
      "./public/images/news/busan-jagalchi.webp",
      "./public/images/news/busan-bexco-inside.webp",
      "./public/images/news/busan-gwangan-night.webp",
      "./public/images/news/gwangju-yangdong-market.webp",
      "./public/images/news/gwangju-station-taxi.webp",
      "./public/images/news/gwangju-skyline.webp",
      "./public/images/news/daejeon-night.webp",
      "./public/images/news/daejeon-hanbit-night.webp",
      "./public/images/news/daejeon-railway-market.webp",
      "./public/images/news/seoul-mangwon-market.webp",
      "./public/images/news/seoul-market-food.webp",
      "./public/images/news/seoul-insadong-lanterns.webp",
      "./public/images/news/korea-hanmi-factory.webp",
      "./public/images/news/korea-hanok-house.webp",
      "./public/images/news/goyang-kintex-station.webp",
      "./public/images/news/jeju-dongmun-market.webp",
      "./public/images/news/jeju-jungang-mall.webp",
    ],
  },
  // jsdom 은 Node 동적 require 를 다수 사용 — Turbopack 의 외부 모듈 hash
  // mangling 이 'jsdom-<hash>' 별칭으로 변환해 require stack 에서 못 찾는
  // 빌드 에러 발생 (admin/blog/[id], blog/[slug] 페이지 빌드 깨짐).
  // serverExternalPackages 로 명시하면 번들에 포함하지 않고 node_modules 의
  // jsdom 을 그대로 require → 정상 작동.
  // isomorphic-dompurify 는 내부에서 jsdom 을 사용 (lib/html-sanitize.ts).
  // @ohah/hwpjs 는 네이티브 모듈(.node napi, hwp5 파싱). 번들 제외 → node_modules
  // 플랫폼 prebuilt(@ohah/hwpjs-linux-x64-gnu 등)를 런타임 require (강원 hwp 본문).
  // unpdf 는 내부 import.meta 직접 접근 때문에 webpack 번들 시 Critical dependency warning 발생.
  // cron/collector 서버 런타임에서만 필요하므로 외부화해 node_modules ESM 으로 로드한다.
  serverExternalPackages: ["jsdom", "isomorphic-dompurify", "@ohah/hwpjs", "unpdf", "satori", "harfbuzzjs", "ws"],

  // keepioo 는 정적 페이지가 많아 로컬/CI 작은 러너에서 Next build worker 31개가
  // thread 한도에 걸릴 수 있다. 기본 4개로 제한하고 필요 시 NEXT_BUILD_CPUS 로 조정.
  experimental: {
    cpus: Number.parseInt(process.env.NEXT_BUILD_CPUS ?? "4", 10),
  },

  // IndexNow 표준 — 검색엔진 봇이 root path 의 {key}.txt 를 GET 해 키 검증.
  // /api/indexnow-key 로 rewrite 해 동일 키 응답 (api 라우트가 INDEXNOW_KEY env 반환).
  // 정규식: 32~128자 hex 만 — robots.txt·sitemap.xml 등 다른 root 파일과 안전 분리.
  async rewrites() {
    return [
      {
        source: "/:key([a-f0-9]{32,128}).txt",
        destination: "/api/indexnow-key",
      },
    ];
  },

  // 보안 헤더 — 외부 LLM 평가에서 HSTS 만 있고 나머지 부재 지적.
  async headers() {
    // Content-Security-Policy — 외부 스크립트(AdSense·GA·Toss) 도메인 명시.
    // 가장 관대한 정책으로 enforce — 사이트 깨짐 위험 최소화.
    // unsafe-inline 허용: Next.js 의 inline script/style + _next/ chunks 호환.
    // unsafe-eval 은 report-only 관찰에서 의존성이 없어 enforce 에서 제거.
    //
    // 외부 도메인 화이트리스트:
    //   - AdSense: pagead2.googlesyndication.com·googleads.g.doubleclick.net·googleadservices.com
    //   - GA4: googletagmanager.com·google-analytics.com
    //   - Toss: js.tosspayments.com·api.tosspayments.com
    //   - Supabase: *.supabase.co (DB·Auth·Storage·realtime)
    //   - Pretendard CDN: cdn.jsdelivr.net (globals.css 의 woff)
    //   - 이미지·뉴스 썸네일: data:·https:·blob: 모두 허용 (외부 출처 다양)
    //   - 폰트: data:·cdn.jsdelivr.net
    //
    // 깨짐 시 즉시 롤백 가능 — Vercel Deployments 에서 이전 commit Promote.
    const csp = buildContentSecurityPolicy();
    const cspReportOnly = buildReportOnlyContentSecurityPolicy();

    const publicPageCacheHeaders = [
      {
        key: "Cache-Control",
        value: "public, s-maxage=86400, stale-while-revalidate=31449600",
      },
    ];
    const publicShortCacheHeaders = [
      {
        key: "Cache-Control",
        value: "public, s-maxage=60, stale-while-revalidate=31535940",
      },
    ];

    return [
      // Vercel production runtime 에서 proxy 를 벗어난 공개 정적/ISR 페이지도
      // private no-store 로 내려가는 회귀가 있어 공개 SEO 페이지만 명시 캐시.
      // 로그인 상태·결제·마이페이지·가격표처럼 사용자 상태가 섞이는 페이지는 제외한다.
      { source: "/help", headers: publicPageCacheHeaders },
      { source: "/privacy", headers: publicPageCacheHeaders },
      { source: "/terms", headers: publicPageCacheHeaders },
      { source: "/refund", headers: publicPageCacheHeaders },
      { source: "/consult", headers: publicPageCacheHeaders },
      { source: "/login", headers: publicPageCacheHeaders },
      { source: "/signup", headers: publicPageCacheHeaders },
      { source: "/signup/sent", headers: publicPageCacheHeaders },
      { source: "/forgot-password", headers: publicPageCacheHeaders },
      { source: "/reset-password", headers: publicPageCacheHeaders },
      { source: "/guides", headers: publicShortCacheHeaders },
      {
        source: "/:path*",
        headers: [
          // 클릭재킹 차단 — 다른 사이트 iframe 안에 keepioo 임베드 금지
          { key: "X-Frame-Options", value: "DENY" },
          // MIME sniffing 차단 — Content-Type 무시한 실행 가능 차단
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Referrer 정책 — same-origin 은 풀 URL, 외부는 origin 만 (이메일 추적 차단)
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // 권한 정책 — 카메라·마이크·위치·결제 API 사용 차단 (필요 없음)
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          // CSP — 외부 스크립트 화이트리스트 + 인라인 허용 (Next.js 호환)
          { key: "Content-Security-Policy", value: csp },
          // CSP report-only — enforce 와 동일한 정책을 관찰용으로도 수집. 강제 차단 없이 /api/csp-report 로 수집.
          { key: "Content-Security-Policy-Report-Only", value: cspReportOnly },
        ],
      },
    ];
  },
};

// Vercel production builds can OOM while Sentry uploads hundreds of source maps
// for this large Next app. Keep Sentry runtime capture/tunnel enabled, but allow
// the deployment command to disable build-time sourcemap work explicitly.
const disableSentrySourcemaps = process.env.SENTRY_DISABLE_SOURCEMAPS === "1";

// Sentry build-time wrap — source map 업로드 + tunneling 등 활성화
// 환경변수(SENTRY_ORG·SENTRY_PROJECT·SENTRY_AUTH_TOKEN) 미등록 상태에서도
// 빌드 자체는 깨지지 않음 (Sentry CLI 단계가 noop 으로 동작).
// silent: CI 환경에서만 로그 출력, 로컬 dev 는 조용하게.
// tunnelRoute: /monitoring 으로 Sentry 요청을 우회 → adblocker 회피.
// sourcemaps.deleteSourcemapsAfterUpload: 업로드 후 prod 번들에서 .map 삭제 →
//   public 에 sourcemap 노출 차단 (v10 표준, 구 hideSourceMaps 대체).
export default withSentryConfig(nextConfig, {
  silent: !process.env.CI,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  tunnelRoute: "/monitoring",
  sourcemaps: disableSentrySourcemaps
    ? { disable: true }
    : {
        deleteSourcemapsAfterUpload: true,
      },
});
