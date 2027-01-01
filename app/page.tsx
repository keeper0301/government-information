import nextDynamic from "next/dynamic";
import { EligibilityDemoStrip } from "@/components/eligibility-demo-strip";
import { AdSlot } from "@/components/ad-slot";
import { ADSENSE_REVIEW_MODE } from "@/lib/adsense-review-mode";
import { AppInvite } from "@/components/app-invite";
import { HomeEditorialShell } from "@/components/home-editorial-shell";

// FloatingWishWidget — 좌측 하단 floating 위젯, 즉시 노출 불필요.
// nextDynamic 으로 청크 분리 → 메인 번들 가벼움.
const FloatingWishWidget = nextDynamic(
  () =>
    import("@/components/wish-form-floating").then((m) => ({
      default: m.FloatingWishWidget,
    })),
  { loading: () => null },
);

// 홈페이지는 로그인 사용자·비로그인 사용자마다 프로필 자동 채움이 달라서
// ISR 대신 요청마다 렌더링 (매 요청 ~수십ms, 성능 영향 미미)
export const dynamic = "force-dynamic";

// 홈을 두 번 그리지 않습니다. 광고 설정은 광고와 기존 참여 위젯에만 적용합니다.
export default function Home() {
  return <>
    <main>
      <HomeEditorialShell />
      <AppInvite home />
    </main>
    <EligibilityDemoStrip />
    {!ADSENSE_REVIEW_MODE && <AdSlot placement="home" />}
    {!ADSENSE_REVIEW_MODE && <FloatingWishWidget />}
  </>;
}
