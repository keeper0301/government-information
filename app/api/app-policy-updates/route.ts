import { createPublicClient } from "@/lib/supabase/public";
import { policyPool } from "@/lib/app-policy-pool";
import { cleanPreferences, rankPolicies } from "@/lib/app-policy-match";

type AlertCard = Awaited<ReturnType<typeof policyPool>>["cards"][number];

function validDay(day: string) {
  const time = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
}

function recentNotice(card: AlertCard, first: string, today: string) {
  if (card.published_at === null && card.intakeVerified) {
    const { apply_start, apply_end } = card;
    return !!apply_start && !!apply_end && validDay(apply_start) && validDay(apply_end)
      && first <= apply_start && apply_start <= today && today <= apply_end;
  }
  if (!card.published_at || !validDay(card.published_at.slice(0, 10))) return false;
  const time = Date.parse(card.published_at);
  if (!Number.isFinite(time)) return false;
  const day = new Date(time + 9 * 3600000).toISOString().slice(0, 10);
  return first <= day && day <= today;
}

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
    // 앱은 등록 시각으로 중복 발송을 막으므로 정렬과 전달 시각은 유지합니다.
    const first = new Date(Date.parse(today + "T00:00:00Z") - 6 * 86400000).toISOString().slice(0, 10);
    const candidates = cards.filter(card => valid.has(card.id) && recentNotice(card, first, today) &&
      Date.parse(card.created_at) <= now &&
      Date.parse(card.created_at) >= now - 7 * 86400000 && card.title?.trim() &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(card.id))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    // 신규 저장일이 신청 기간을 보장하지 않는다. 마감일 있는 첫 후보 앞의 자료만 한 번에 확인한다.
    const pending: string[] = [];
    for (const card of candidates) {
      if (card.apply_end) break;
      pending.push(card.id);
    }
    const allowed = new Set<string>();
    if (pending.length) {
      const { data, error } = await createPublicClient().from("welfare_programs")
        .select("id,source_code").in("id", pending);
      if (error || !data) throw new Error("알림 수집처 확인 실패");
      for (const row of data) {
        if (row.source_code && row.source_code !== "local-welfare") allowed.add(row.id);
      }
    }
    const latest = candidates.find(card => card.apply_end || allowed.has(card.id));
    return Response.json({ latest: latest ? {
      id: latest.id,
      title: ((latest.published_at === null ? "[접수 시작] " : "") + latest.title).slice(0, 120),
      created: Date.parse(latest.created_at),
    } : null }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "새 정책을 확인할 수 없습니다." }, { status: 503 });
  }
}
