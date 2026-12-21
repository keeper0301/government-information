// ============================================================
// /about — 정책알리미(keepioo.com) 소개
// ============================================================
// 서비스 미션·운영 방식·데이터 출처·연락처를 한 페이지에 정리.
// AdSense 검수자에게 "사이트가 누구이고 왜 만들어졌는지" 명확히 전달.
// E-E-A-T(전문성·경험·권위·신뢰) 시그널 보강 페이지.
// ============================================================
import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ADSENSE_REVIEW_MODE } from "@/lib/adsense-review-mode";
import { getGuides, getGuideDisplayDates } from "@/lib/policy-guides";
import { getGuideEvidence } from "@/lib/guide-evidence";

export const metadata: Metadata = {
  title: "정책알리미 소개 | keepioo.com",
  description:
    "정책알리미는 정부의 복지·대출·지원금 정책을 한곳에 모아 누구나 쉽게 찾고 받을 수 있도록 돕는 서비스입니다. 데이터 출처·운영 방식·연락처를 안내합니다.",
  alternates: { canonical: "/about" },
  openGraph: {
    title: "정책알리미 소개 | keepioo.com",
    description:
      "정부 복지·대출·지원금 정책을 쉽게 찾고 받을 수 있도록 돕는 서비스",
    type: "website",
  },
};

// ISR — 소개 페이지는 갱신 드물어 1일 캐시
export const revalidate = 86400;

// 운영 통계 — 매일 갱신되는 실 카운트 (welfare/loan 활성 + 블로그 발행)
// graceful: 한 fetch 실패해도 0 으로 표시 (페이지 자체는 살아있음).
async function loadOpsStats() {
  try {
    const supabase = await createClient();
    const today = new Date().toISOString().split("T")[0];
    const [welfare, loan, blog, news] = await Promise.all([
      supabase
        .from("welfare_programs")
        .select("*", { count: "estimated", head: true })
        .is("duplicate_of_id", null)
        .or(`apply_end.gte.${today},apply_end.is.null`),
      supabase
        .from("loan_programs")
        .select("*", { count: "estimated", head: true })
        .is("duplicate_of_id", null)
        .or(`apply_end.gte.${today},apply_end.is.null`),
      supabase
        .from("blog_posts")
        .select("*", { count: "estimated", head: true })
        .not("published_at", "is", null),
      ADSENSE_REVIEW_MODE
        ? Promise.resolve({ count: 0 })
        : supabase
            .from("news_posts")
            .select("*", { count: "estimated", head: true })
            .not("published_at", "is", null),
    ]);
    return {
      welfare: welfare.count ?? 0,
      loan: loan.count ?? 0,
      blog: blog.count ?? 0,
      news: news.count ?? 0,
    };
  } catch {
    return { welfare: 0, loan: 0, blog: 0, news: 0 };
  }
}

export default async function AboutPage() {
  const stats = await loadOpsStats();
  const totalPolicies = stats.welfare + stats.loan;
  const publishedGuides = ADSENSE_REVIEW_MODE ? await getGuides(8, { publicationOnly: true }) : [];

  // AboutPage JSON-LD — schema.org/AboutPage 명시. 검색엔진이 "이 페이지는 소개 페이지" 인식.
  // 2026-05-27: Person schema + Organization.founder 제거 — 사장님 본명 SEO/AI 색인 외부 노출 회피.
  // 법적 표기(전상법 §13, 개인정보보호법 §31)는 본문(라인 183 등)에서 충족.
  const aboutPageJsonLd = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: "정책알리미 소개",
    description:
      "정책알리미는 정부 복지·대출·지원금 정책을 한곳에 모아 누구나 쉽게 받을 수 있도록 돕는 서비스입니다.",
    url: "https://www.keepioo.com/about",
    inLanguage: "ko-KR",
    mainEntity: {
      "@type": "Organization",
      name: "키피오 (keepioo)",
      url: "https://www.keepioo.com",
      foundingDate: "2026-04",
    },
  };

  return (
    <main className="min-h-screen bg-grey-50 pt-[80px] pb-20">
      {/* JSON-LD: AboutPage (페이지 분류). 검색엔진이 소개 페이지로 인식. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(aboutPageJsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <div className="max-w-[720px] mx-auto px-5">
        {/* 헤더 */}
        <header className="mb-10">
          <h1 className="text-[28px] md:text-[36px] font-extrabold text-grey-900 tracking-[-0.6px] mb-3">
            정책알리미 소개
          </h1>
          <p className="text-[15px] md:text-[17px] text-grey-700 leading-[1.7]">
            누구나 받을 수 있는 정부 정책을 놓치지 않도록 도와드려요.
          </p>
        </header>

        {/* 운영자 동기 — 사장님 개인 스토리. AdSense "왜 이 사이트를 만들었나"
            E-E-A-T 경험(Experience) 시그널. 검수자가 사이트 진정성 인식. */}
        <Section title="왜 만들었나요">
          <p>
            정부 정책은 항상 누군가에게 절실합니다. 하지만 &ldquo;내가 받을 수 있는
            정책이 있는데도 몰라서 놓쳤다&rdquo; 는 사연을 너무 자주 봤습니다.
            정책 정보가 부처별·지자체별 사이트에 흩어져 있고, 신청 마감일이
            지난 뒤에야 알게 되는 일이 반복됩니다.
          </p>
          <p className="mt-3">
            정책알리미는 이 격차를 줄이려고 만들었습니다. 정부가 공개한 정책
            데이터를 한곳에 모으고, 사용자의 나이·지역·가구·소득에 맞춰
            &ldquo;내가 받을 수 있는 정책&rdquo; 만 추려서 보여드립니다. 글마다
            출처가 확인된 자료에는 원문 링크를 두어 직접 확인하고 신청할 수 있게
            합니다.
          </p>
        </Section>

        {/* 미션 */}
        <Section title="우리가 만들고 싶은 것">
          <p>
            매년 정부와 지자체에서 수천 개의 복지·대출·지원금 정책이 발표됩니다.
            하지만 정보가 부처별·홈페이지별로 흩어져 있어 정작 도움이 필요한
            국민이 자기에게 맞는 정책을 찾기는 어렵습니다.
          </p>
          <p className="mt-3">
            정책알리미는 흩어진 정책을 한곳에 모으고, 사용자의 나이·지역·직업·
            가구 상태를 바탕으로 적합한 정책을 추천합니다. 신청 마감일이 가까운
            정책은 알림으로 알려드려 신청 기회를 놓치지 않게 합니다.
          </p>
          <p className="mt-3">
            한 사람의 운영자가 운영과 정정을 책임집니다. 모든 자료를 매일 직접 검수했다는 뜻은 아닙니다.
            대규모 광고나 외부 투자 없이 사용자 신뢰만으로 자생할 수 있는 공공 정보
            서비스를 목표로 하고 있습니다.
          </p>
        </Section>

        {/* 운영자 — AdSense E-E-A-T 신원 신뢰 신호 */}
        <Section title="누가 운영하나요">
          <p>
            정책알리미는 1인 사업자가 직접 운영하는 정보 서비스입니다.
            사용자의 개인정보 보호와 정책 데이터의 정확성에 대한 모든 책임은
            아래 운영자가 직접 집니다.
          </p>
          <ul className="mt-3 space-y-2 text-grey-700">
            <li>
              상호: <b className="text-grey-900">키피오 (keepioo)</b>
            </li>
            <li>
              대표 / 개인정보보호책임자:{" "}
              <b className="text-grey-900">최관철</b>
            </li>
            <li>사업자 등록번호: 657-24-02265</li>
            <li>통신판매업 신고번호: 2026-전남순천-7182</li>
            <li>서비스 운영 시작: 2026년 4월</li>
            <li>
              호스팅 / 인프라: Vercel · Supabase · Resend (해외 인프라 사용,
              개인정보처리방침 명시)
            </li>
          </ul>
          <p className="mt-3 text-[13px] text-grey-600">
            사용자 데이터는 위 운영자만 접근하며, 광고·마케팅 제3자에게 판매하지
            않습니다. 자세한 처리 항목은{" "}
            <Link href="/privacy" className="text-blue-600 hover:underline">
              개인정보처리방침
            </Link>{" "}
            을 참고해 주세요.
          </p>
        </Section>

        {/* 운영 신뢰 — 재심사 기간에는 대량 수치보다 검수·해설 기준을 우선 설명. */}
        <Section title="지금 정책알리미는">
          <p>
            정책알리미는 정부·지자체가 공개한 정책 정보를 모은 뒤, 사용자가 신청 전에
            판단해야 하는 기준을 다시 정리합니다. 단순히 많은 공고를 나열하는 것보다
            자격 조건, 준비 서류, 중복 수급 제한, 마감 확인 순서를 분명히 설명하는 데
            초점을 둡니다.
          </p>
          <ul className="mt-3 space-y-2 text-grey-700">
            <li>
              <b className="text-grey-900">대표 가이드 우선 노출</b>: 신청 전 확인할
              신청 실수·서류·중복 제한을 해설한 가이드와 카테고리 허브를 중심으로 보여줍니다.
            </li>
            <li>
              <b className="text-grey-900">공식 출처 확인</b>: 금액·대상·기간처럼 바뀔 수 있는
              정보는 원문 링크를 함께 두어 사용자가 기관 페이지에서 다시 확인할 수 있게 합니다.
            </li>
            <li>
              <b className="text-grey-900">중복·마감 정리</b>: 같은 정책의 여러 출처와 이미 끝난
              정책은 사용자 노출에서 줄여 검색과 신청 판단을 방해하지 않게 합니다.
            </li>
            <li>
              <b className="text-grey-900">신청 전 확인 순서</b>: 정책을 보기 전에
              자격, 준비 서류, 공식 원문, 마감 상태를 먼저 확인하도록 안내합니다.
            </li>
            {!ADSENSE_REVIEW_MODE && (
              <li>
                <b className="text-grey-900">운영 규모</b>: 활성 정책
                {" "}<b className="text-blue-700">{totalPolicies.toLocaleString("ko-KR")}건</b>,
                발행 가이드 {stats.blog.toLocaleString("ko-KR")}편을 주기적으로 점검합니다.
              </li>
            )}
          </ul>
        </Section>

        {/* 데이터 출처 */}
        <Section title="데이터는 어디서 가져오나요">
          <p className="mb-3">
            정책 사실은 공공 데이터 포털과 담당 기관의 공식 안내를 우선합니다.
            뉴스·보도자료는 맥락을 위한 별도 자료이며, 사용자는 정책
            상세 페이지에서 원본 사이트로 이동해 직접 확인할 수 있습니다.
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-grey-700">
            <li>공공데이터포털 (data.go.kr) — 복지·대출·창업 정책</li>
            <li>복지로 (bokjiro.go.kr) — 중앙·지자체 복지 사업</li>
            <li>온라인청년센터 (youthcenter.go.kr) — 청년 정책</li>
            <li>중소벤처기업부 (mss.go.kr) — 소상공인·중소기업 지원</li>
            <li>각 지자체 공식 공고·보도자료 — 정책 변경 확인용 보조 자료</li>
            <li>대한민국 정책브리핑 (korea.kr) — 부처별 정책 발표 확인용 보조 자료</li>
          </ul>
        </Section>

        {/* 운영 방식 */}
        <Section title="운영 방식">
          <p>
            정책알리미는 공식 출처에서 확인 가능한 정보를 바탕으로 정책별 대상, 신청 전
            확인할 조건, 준비해야 할 서류를 정리합니다. 마감이 지난 정책이나 중복 정책은
            사용자에게 우선 노출하지 않습니다.
          </p>
          <p className="mt-3">
            자동수집과 AI는 자료 후보와 초안을 정리하는 데 쓰일 수 있습니다.
            수집·작성 성공은 사람의 검수 완료를 뜻하지 않습니다. 출처 대조와
            운영자 편집 검수 기록이 없는 글은 확인 필요 상태로 안내합니다.
          </p>
          <p className="mt-3">
            가이드는 신청 전 준비 질문을 설명하고 공고는 원문을 찾는 데 쓰입니다. 광고계정 승인과 콘텐츠 검수는 별개입니다. 확인되지 않은 자료를 승인 뒤 자동으로 수익화하지 않습니다.
          </p>
        </Section>

        <Section title="정확성을 어떻게 보완하나요">
          <p>
            정책알리미는 정부·지자체 원문을 그대로 복사해 끝내지 않습니다. 사용자에게
            필요한 판단 기준인 대상 조건, 제출 서류, 중복 수급 제한, 마감·예산 소진
            가능성을 별도 가이드와 허브 설명으로 보완합니다.
          </p>
          <p className="mt-3">
            다만 최종 신청 권한은 각 기관에 있습니다. 그래서 모든 상세 페이지에는
            공식 원문 또는 신청처 링크를 두고, 애매한 조건은 담당 기관에 확인하도록
            안내합니다. 이 선을 넘겨 확정적으로 받을 수 있다고 과장하지 않습니다.
          </p>
        </Section>

        {ADSENSE_REVIEW_MODE && publishedGuides.length > 0 && (
          <Section title="지금 공개 중인 신청 가이드">
            <p>
              아래 글은 공식 출처를 확인한 뒤 운영자가 편집 검수한 대표 가이드입니다.
              금액·현재 접수 여부는 글마다 연결된 원문에서 다시 확인하세요.
            </p>
            <ul className="mt-3 space-y-2">
              {publishedGuides.map((guide) => (
                <li key={guide.slug}>
                  <Link href={`/guides/${guide.slug}`} className="text-blue-600 hover:underline">
                    {guide.title}
                  </Link>
                  <span className="text-grey-600">
                    {" "}· 내용 수정 {getGuideDisplayDates(guide).updatedAt?.slice(0, 10) ?? "기록 없음"}
                    {getGuideEvidence(guide)?.sources[0]?.checkedAt
                      ? ` · 출처 확인 ${getGuideEvidence(guide)!.sources[0].checkedAt}`
                      : ""}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3">
              전체 목록은 <Link href="/guides" className="text-blue-600 hover:underline">정책 가이드</Link>에서,
              대상별 확인 순서는{" "}
              <Link href="/c/youth" className="text-blue-600 hover:underline">청년</Link>,{" "}
              <Link href="/c/senior" className="text-blue-600 hover:underline">노년</Link>,{" "}
              <Link href="/c/business" className="text-blue-600 hover:underline">소상공인</Link>,{" "}
              <Link href="/c/housing" className="text-blue-600 hover:underline">주거</Link> 허브에서 볼 수 있습니다.
            </p>
          </Section>
        )}

        <Section title="편집·검수 기준">
          <p>
            정책알리미의 핵심 콘텐츠는 단순 목록이 아니라 신청자가 실제로 판단해야 할
            기준을 설명하는 데 맞춰져 있습니다. 정책 원문에서 확인 가능한 정보와
            자체 해설을 분리하고, 금액·대상·기간처럼 바뀔 수 있는 정보는 공식 출처
            링크를 통해 다시 확인하도록 안내합니다.
          </p>
          <ul className="mt-3 list-disc pl-5 space-y-1.5">
            <li>정부·공공기관·지자체 공식 페이지를 우선 출처로 사용합니다.</li>
            <li>중복 정책과 마감 지난 정책은 사용자 노출에서 줄입니다.</li>
            <li>신청 전 체크리스트, 반려 가능성, 필요 서류를 별도 문장으로 보강합니다.</li>
            <li>오류 제보는 <Link href="/contact" className="text-blue-600 hover:underline">문의하기</Link>에서 접수해 원문과 대조합니다.</li>
          </ul>
        </Section>

        <Section title={ADSENSE_REVIEW_MODE ? "운영 기준" : "서비스 운영 비용"}>
          {ADSENSE_REVIEW_MODE ? (
            <p>
              광고·가입 전환보다 신청 전 확인할 정보를 먼저 제공합니다. 대표 가이드,
              카테고리 허브, 편집·출처·정정 정책처럼 사람이 읽고 확인할 수 있는 페이지를
              중심으로 공개하고, 신청 가능 여부는 각 기관 공식 원문에서 최종 확인하도록 안내합니다.
            </p>
          ) : (
            <p>
              정책알리미의 정보 검색·맞춤 추천·기본 알림은 모두 무료입니다.
              서비스 운영을 위해 일부 페이지에 Google AdSense 광고와 선택형 유료
              구독(베이직·프로)을 함께 운영합니다. 광고는 정부 정책 정보의
              신뢰성과 충돌하지 않도록 가독성을 우선해 배치합니다.
            </p>
          )}
        </Section>

        {/* 정확성과 면책 */}
        <Section title="정확성과 책임">
          <p>
            정책알리미는 공공 데이터를 가공해 안내하는 서비스이며, 신청 자격·
            지원 금액·마감일 등 최종 확정 정보는 반드시 각 정책의 원문 사이트
            또는 담당 기관에 문의해 확인하시기 바랍니다.
          </p>
          <p className="mt-3">
            데이터 수집·가공 과정에서 오류가 발견되면 즉시 정정합니다.
            잘못된 정보를 발견하셨다면 아래 연락처로 알려 주세요.
          </p>
        </Section>

        {/* 연락처 */}
        <Section title="연락처">
          <ul className="space-y-2 text-grey-700">
            <li>
              운영자: <b className="text-grey-900">키피오 (keepioo)</b>
            </li>
            <li>
              이메일:{" "}
              <a
                href="mailto:keeper0301@gmail.com"
                className="text-blue-600 hover:underline"
              >
                keeper0301@gmail.com
              </a>
            </li>
            <li>
              사업자 정보·도움말은 페이지 하단 푸터와{" "}
              <Link href="/help" className="text-blue-600 hover:underline">
                /help
              </Link>, 문의 접수는{" "}
              <Link href="/contact" className="text-blue-600 hover:underline">
                /contact
              </Link>
              에서 확인할 수 있어요.
            </li>
          </ul>
        </Section>

        {/* 빠른 링크 */}
        <nav
          aria-label="빠른 링크"
          className="mt-10 pt-6 border-t border-grey-100 text-[14px] text-grey-700"
        >
          <p className="mb-3 font-semibold text-grey-900">바로 가기</p>
          <ul className="grid grid-cols-2 gap-2">
            {!ADSENSE_REVIEW_MODE && <QuickLink href="/welfare" label="복지정보" />}
            {!ADSENSE_REVIEW_MODE && <QuickLink href="/loan" label="대출·지원금" />}
            {!ADSENSE_REVIEW_MODE && <QuickLink href="/news" label="정책 소식" />}
            {!ADSENSE_REVIEW_MODE && <QuickLink href="/blog" label="정책 블로그" />}
            <QuickLink href="/guides" label="정책 가이드" />
            <QuickLink href="/c/youth" label="청년 허브" />
            <QuickLink href="/c/senior" label="노년 허브" />
            <QuickLink href="/c/housing" label="주거 허브" />
            <QuickLink href="/c/business" label="소상공인 허브" />
            <QuickLink href="/editorial-policy" label="편집 정책" />
            {!ADSENSE_REVIEW_MODE && <QuickLink href="/recommend" label="맞춤 추천" />}
            <QuickLink href="/help" label="도움말" />
            <QuickLink href="/contact" label="문의하기" />
          </ul>
        </nav>
      </div>
    </main>
  );
}

// 페이지 내 섹션 — h2 + 본문 묶음
function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-white rounded-2xl border border-grey-100 p-6 md:p-7 mb-4">
      <h2 className="text-[18px] md:text-[20px] font-bold text-grey-900 mb-3 tracking-[-0.3px]">
        {title}
      </h2>
      <div className="text-[14px] md:text-[15px] text-grey-700 leading-[1.8]">
        {children}
      </div>
    </section>
  );
}

// 푸터 빠른 링크 1개
function QuickLink({ href, label }: { href: string; label: string }) {
  return (
    <li>
      <Link
        href={href}
        className="flex items-center min-h-[44px] px-3 rounded-xl bg-white border border-grey-200 text-grey-700 hover:bg-grey-50 hover:border-grey-300 no-underline transition-colors"
      >
        {label} →
      </Link>
    </li>
  );
}
