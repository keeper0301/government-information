import { policyPool } from "@/lib/app-policy-pool";
import { cleanPreferences, rankPolicies } from "@/lib/app-policy-match";

// 로그인 정보나 기기 식별자 없이, 선택한 공개 조건의 최신 한 건만 전달합니다.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const region = params.get("region") ?? "";
  const category = params.get("category") ?? "";
  const prefs = cleanPreferences({ 지역: region, 분야: category });
  if (!prefs.지역 || prefs.지역 !== region || (prefs.분야 ?? "") !== category) {
    return Response.json({ error: "알림 조건을 확인하세요." }, { status: 400 });
  }
  try {
    const { cards, today } = await policyPool(region, category, true);
    const valid = new Set(rankPolicies(cards, prefs, today).map(item => item.card.id));
    const now = Date.now();
    const latest = cards.filter(card => valid.has(card.id) && Date.parse(card.created_at) <= now &&
      Date.parse(card.created_at) >= now - 7 * 86400000 && card.title?.trim() &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(card.id))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
    return Response.json({ latest: latest ? {
      id: latest.id, title: latest.title.slice(0, 120), created: Date.parse(latest.created_at),
    } : null }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "새 정책을 확인할 수 없습니다." }, { status: 503 });
  }
}
