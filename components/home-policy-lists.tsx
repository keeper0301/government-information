import Link from "next/link";
import { Suspense } from "react";
import { HomeRecommendAuto } from "@/components/home-recommend-auto";
import { loadUserProfile } from "@/lib/personalization/load-profile";
import { PushSubscribeBanner } from "@/components/push-subscribe-banner";
import { loadHomeWelfare } from "@/lib/welfare-listing";
import { getPopularPicks } from "@/lib/popular-picks";
import { quarterlyDisplay } from "@/lib/policy/quarterly-periods";
import { koreanDay, programDeadline } from "@/lib/policy/application-deadline";

type Entry = { href: string; title: string; end?: string | null };
type Section = { title: string; href: string; rows: Entry[]; failed: boolean };

function PolicyColumn({ section }: { section: Section }) {
  return <section className="min-w-0 rounded-2xl border border-grey-200 px-5 py-4">
    <h2 className="text-xl font-bold text-grey-900">
      <Link prefetch={false} href={section.href} className="flex min-h-12 items-center justify-between no-underline">
        {section.title}<span className="text-sm text-blue-700">전체 보기 →</span>
      </Link>
    </h2>
    {section.rows.length ? <ul className="divide-y divide-grey-100">
      {section.rows.map(row => <li key={row.href}>
        <Link href={row.href} prefetch={false}
          className="block min-h-12 py-3 text-grey-900 hover:text-blue-700 no-underline break-words leading-relaxed">
          {row.end && <time dateTime={row.end} className="block text-sm font-semibold text-blue-700">{row.end} 마감</time>}
          {row.title}
        </Link>
      </li>)}
    </ul> : <p className="py-3 text-grey-600">{section.failed
      ? "목록을 불러오지 못했습니다. 전체 보기에서 다시 확인해 주세요."
      : "추가로 표시할 공고가 없습니다."}</p>}
  </section>;
}

// 회원 추천은 요청별로 처리해 다른 사람의 결과가 섞이지 않게 합니다.
async function MemberPicks() {
  try {
    const profile = await loadUserProfile();
    if (!profile) return null;
    const cards = profile.isEmpty ? null : await HomeRecommendAuto({ profile });
    return <div className="max-w-content mx-auto px-6 lg:px-10">
      {cards}
      <PushSubscribeBanner isLoggedIn />
    </div>;
  } catch {
    return null;
  }
}

export async function HomePolicyLists() {
  const today = koreanDay();
  const [latest, urgent, popular] = await Promise.allSettled([
    loadHomeWelfare(today, "recent"), loadHomeWelfare(today, "deadline"), getPopularPicks(12),
  ]);
  // 임박한 정책을 먼저 배정합니다. 서로 다른 종류의 같은 번호는 별개입니다.
  const seen = new Set<string>();
  function choose(rows: Entry[]) {
    const result: Entry[] = [];
    for (const row of rows) {
      if (!row.title?.trim() || seen.has(row.href)) continue;
      seen.add(row.href);
      result.push(row);
      if (result.length === 4) break;
    }
    return result;
  }
  function welfare(source: typeof latest, closing: boolean) {
    if (source.status === "rejected") return [];
    return choose(source.value.flatMap(row => {
      const { dday, isClosed, endDate } = quarterlyDisplay(row)?.deadline ?? programDeadline(row);
      if (isClosed || (closing && (dday == null || dday > 14))) return [];
      return [{ href: "/welfare/" + row.id, title: row.title, end: closing ? endDate : null }];
    }));
  }
  const due = welfare(urgent, true);
  const recent = welfare(latest, false);
  const picks = popular.status === "fulfilled" ? choose(popular.value.map(row => ({
    href: "/" + row.kind + "/" + row.id, title: row.title,
  }))) : [];
  const sections = [
    { title: "최신 지원 정책", href: "/welfare?sort=recent", rows: recent, failed: latest.status === "rejected" },
    { title: "인기 정책", href: "/popular", rows: picks, failed: popular.status === "rejected" },
    { title: "마감 임박", href: "/welfare", rows: due, failed: urgent.status === "rejected" },
  ];
  return <>
    <div className="max-w-content mx-auto grid gap-4 px-6 lg:px-10 lg:grid-cols-3">
      {sections.map(section => <PolicyColumn key={section.title} section={section} />)}
    </div>
    <Suspense fallback={null}><MemberPicks /></Suspense>
  </>;
}
