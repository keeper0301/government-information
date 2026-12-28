import { HomeLocalRecommend } from "@/components/home-local-recommend";
import { loadUserProfile } from "@/lib/personalization/load-profile";

// 현재 요청의 회원 정보만 사용합니다. 공개 안내와 회원별 결과를 함께 저장하지 않습니다.
export async function HomeMemberLocal() {
  try {
    const profile = await loadUserProfile();
    if (!profile?.signals.region || !profile.signals.district?.trim()) return null;

    // 마이페이지와 같은 관할·마감 검사를 거치고 빈 추천은 여백도 남기지 않습니다.
    const cards = await HomeLocalRecommend({ signals: profile.signals });
    if (!cards) return null;
    return <div className="max-w-content mx-auto px-6 lg:px-10">{cards}</div>;
  } catch {
    // 개인화 조회 장애가 공개 홈 전체의 오류로 이어지지 않도록 합니다.
    return null;
  }
}
