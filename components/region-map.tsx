import Link from "next/link";
import { getWelfareRegionCounts } from "@/lib/home-stats";
import { TrackedLink } from "./tracked-link";
import { EVENTS } from "@/lib/analytics";


// 5×4 grid — 한국 시·도 지리 어림 위치 (위→남, 좌→우).
// null = 빈 칸. 16개 시·도 + 제주 1 = 17.
const GRID: (string | null)[] = [
  null,    "서울", "강원", null,    null,
  "인천", "경기", "충북", "경북", null,
  "충남", "대전", "세종", "대구", "울산",
  "전남광주통합특별시", "전북", "경남", "부산", null,
];

// 정책 수 → 색 강도 (5단계). max 기준 normalize.
function intensityClass(count: number, max: number): string {
  // 0건이어도 지역 목록을 열 수 있습니다.
  // 텍스트는 grey-500 (대비 5.2:1, WCAG AA 통과). grey-400(2.5:1) 은 본문 미달.
  if (count === 0) return "bg-grey-50 text-grey-500";
  const ratio = count / max;
  if (ratio >= 0.7) return "bg-blue-800 text-white";
  if (ratio >= 0.45) return "bg-blue-700 text-white";
  if (ratio >= 0.25) return "bg-blue-200 text-blue-900";
  if (ratio >= 0.1) return "bg-blue-100 text-blue-800";
  return "bg-blue-50 text-blue-700";
}

export async function RegionMap() {
  const counts = await getWelfareRegionCounts();
  const nationwide = counts["전국"];
  const max = Math.max(...Object.values(counts), 1);

  return (
    <section className="max-w-content mx-auto px-6 lg:px-10 py-10 lg:py-16">
      <div className="flex items-baseline justify-between mb-6 max-md:flex-col max-md:items-start max-md:gap-2">
        <h2 className="text-[26px] font-bold tracking-[-0.8px] text-grey-900">
          지역별 지원 정보
        </h2>
        <Link
          href="/welfare"
          className="text-sm font-medium text-grey-600 no-underline hover:text-blue-500 transition-colors max-md:inline-flex max-md:items-center max-md:min-h-[44px] max-md:px-2 max-md:-mx-2"
        >
          복지 전체 보기
        </Link>
      </div>

      <div className="bg-white rounded-3xl shadow-sm p-6 max-md:p-2">
        {/* 5×4 grid — 지리 어림. 모바일도 5 col 유지하되 padding·텍스트 더 작게 */}
        <div className="grid grid-cols-5 gap-2 max-md:gap-1">
          {GRID.map((sido, i) =>
            sido === null ? (
              <div key={`empty-${i}`} aria-hidden="true" />
            ) : (
              <RegionCell key={sido} name={sido} count={counts[sido]} max={max} />
            ),
          )}
        </div>

        {/* 제주 + 전국 별도 카드 (그리드 아래) */}
        <div className="grid grid-cols-2 gap-3 mt-3 max-md:gap-2">
          <RegionCell name="제주" count={counts["제주"]} max={max} />
          <RegionCellFrame
            href="/welfare?region=전국"
            region="전국"
            className="flex flex-col items-center justify-center rounded-xl bg-grey-50 hover:bg-grey-100 transition-colors py-4 max-md:py-3 px-4 text-center no-underline group"
          >
            <div className="text-[11px] font-medium text-grey-600 mb-0.5">전국 대상</div>
            <div className="text-[18px] max-md:text-[16px] font-extrabold tabular-nums text-grey-900">
              {nationwide == null ? "—" : nationwide.toLocaleString("ko-KR")}
              <span className="text-[12px] font-medium text-grey-600 ml-0.5">{nationwide == null ? "" : "건"}</span>
            </div>
          </RegionCellFrame>
        </div>
      </div>

      <p className="text-[12px] text-grey-500 mt-3">
        지역을 누르면 해당 지역의 공고 목록이 열립니다. 숫자는 목록 건수이며 신청 자격과 접수 여부는 공고를 확인하세요.
        {Object.keys(counts).length < GRID.filter(Boolean).length + 2 && " · — 표시는 건수 확인 중"}
      </p>
    </section>
  );
}

// 단일 시·도 박스 — 색 강도 + 지역명 + 카운트 + click 링크
// 모바일: 좁은 width 대비 padding·텍스트 한 단계 작게 + 텍스트 ellipsis 방어
function regionCellLabel(name: string): string[] {
  if (name === "전남광주통합특별시") return ["전남광주", "통합"];
  return [name];
}

function RegionCell({
  name,
  count,
  max,
}: {
  name: string;
  count: number | undefined;
  max: number;
}) {
  const cls = intensityClass(count ?? 0, max);
  const labelLines = regionCellLabel(name);
  return (
    <RegionCellFrame
      href={`/welfare?region=${encodeURIComponent(name)}`}
      region={name}
      title={count == null ? name : `${name} — 지원 정보 ${count.toLocaleString("ko-KR")}건` }
      className={`flex flex-col items-center justify-center rounded-xl min-h-16 px-2 py-3 max-md:px-0 max-md:py-2 text-center no-underline transition-all motion-safe:hover:scale-[1.04] hover:shadow-md ${cls}`}
    >
      <div className="text-[12px] max-md:text-[11px] font-bold tracking-[-0.01em] mb-0.5 leading-tight min-h-[1.2em]">
        {labelLines.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </div>
      <div className="text-[14px] max-md:text-[12px] font-extrabold tabular-nums">
        {count?.toLocaleString("ko-KR") ?? "—"}
      </div>
    </RegionCellFrame>
  );
}

function RegionCellFrame({
  href,
  region,
  title,
  className,
  children,
}: {
  href: string;
  region: string;
  title?: string;
  className: string;
  children: React.ReactNode;
}) {
  // 누르는 반응과 키보드 선택 표시를 모든 지역 버튼에 동일하게 적용합니다.
  return (
    <TrackedLink
      prefetch={false}
      href={href}
      event={EVENTS.HOME_REGION_CARD_CLICKED}
      params={{ region }}
      title={title}
      aria-label={`${region} 정책정보 보기`}
      className={`${className} motion-safe:active:scale-[0.96] active:brightness-90 active:shadow-inner focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 motion-reduce:transition-none`}
    >
      {children}
    </TrackedLink>
  );
}
