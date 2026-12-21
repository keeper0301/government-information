import { safeJsonLd } from "@/lib/json-ld-safe";
import { stripHtmlTags } from "@/lib/utils";

type WebSiteSchemaProps = {
  name: string;
  url: string;
  description: string;
  // 사이트 별칭(브랜드 다표기) — "keepioo"·"키피오" 등. 검색엔진이 다양한
  // 사이트명 검색어를 같은 공식 엔티티로 연결하도록 돕는다 (브랜드 검색 노출 ↑).
  alternateName?: string[];
  searchPath?: string;
};

export function WebSiteSchema({ name, url, description, alternateName, searchPath = "/welfare?q={search_term_string}" }: WebSiteSchemaProps) {
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name,
    url,
    description,
    inLanguage: "ko",
    potentialAction: {
      "@type": "SearchAction",
      target: `${url}${searchPath}`,
      "query-input": "required name=search_term_string",
    },
  };
  if (alternateName && alternateName.length > 0) schema.alternateName = alternateName;
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }}
    />
  );
}

type OrganizationSchemaProps = {
  name: string;
  url: string;
  description: string;
  // 신뢰도·E-E-A-T 시그널을 위한 선택 필드. 모두 옵셔널이라 기존 호출처 무영향.
  legalName?: string;          // 법인/사업자명 정식 표기
  ceoName?: string;            // 대표자명 (founder)
  taxId?: string;              // 사업자등록번호
  email?: string;              // 고객 문의 이메일
  foundingDate?: string;       // ISO 8601 (yyyy-mm-dd)
  // 조직 별칭(브랜드 다표기) — "keepioo"·"키피오" 등. 사이트명 검색 ↔ 공식 엔티티 연결.
  alternateName?: string[];
  // 공식 채널 URL (인스타·블로그 등) — 검색엔진의 브랜드 엔티티 신뢰·연결 신호.
  sameAs?: string[];
};

export function OrganizationSchema({
  name,
  url,
  description,
  legalName,
  ceoName,
  taxId,
  email,
  foundingDate,
  alternateName,
  sameAs,
}: OrganizationSchemaProps) {
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name,
    url,
    description,
    logo: `${url}/api/og-logo`,
    inLanguage: "ko",
  };
  if (alternateName && alternateName.length > 0) schema.alternateName = alternateName;
  if (sameAs && sameAs.length > 0) schema.sameAs = sameAs;
  if (legalName) schema.legalName = legalName;
  if (ceoName) schema.founder = { "@type": "Person", name: ceoName };
  if (taxId) schema.taxID = taxId;
  if (email) {
    schema.contactPoint = {
      "@type": "ContactPoint",
      email,
      contactType: "customer support",
      availableLanguage: ["Korean"],
    };
  }
  if (foundingDate) schema.foundingDate = foundingDate;

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }}
    />
  );
}

type FAQSchemaProps = {
  questions: { question: string; answer: string }[];
};

export function FAQSchema({ questions }: FAQSchemaProps) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.map((q) => ({
      "@type": "Question",
      name: stripHtmlTags(q.question),
      acceptedAnswer: {
        "@type": "Answer",
        text: stripHtmlTags(q.answer),
      },
    })),
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }}
    />
  );
}

type ArticleSchemaProps = {
  title: string;
  description: string;
  url: string;
  datePublished: string;
  dateModified?: string;
  tags?: string[];
};

export function ArticleSchema({ title, description, url, datePublished, dateModified, tags }: ArticleSchemaProps) {
  // 2026-05-11 강화: author/publisher 에 url + logo 추가 → Google rich snippet 자격 충족.
  // author 가 about 페이지 link 보유 → 검수자가 운영자 신원 직접 확인 가능 (E-E-A-T).
  // 2026-05-11 통일: NEXT_PUBLIC_SITE_URL 환경변수 사용 — 다른 파일 (layout/sitemap/robots) 과 일관.
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.keepioo.com";
  const schema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: title,
    description,
    url,
    datePublished,
    dateModified: dateModified || datePublished,
    author: {
      "@type": "Organization",
      name: "정책알리미",
      url: `${siteUrl}/about`,
    },
    publisher: {
      "@type": "Organization",
      name: "정책알리미 (keepioo)",
      url: siteUrl,
      logo: {
        "@type": "ImageObject",
        url: `${siteUrl}/api/og-logo`,
        width: 600,
        height: 600,
      },
    },
    keywords: tags?.join(", "),
    inLanguage: "ko",
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }}
    />
  );
}

type GovernmentServiceSchemaProps = {
  name: string;
  description: string;
  url: string;
  provider: string;
  category: string;
};

// BreadcrumbList — Google 리치 결과의 빵부스러기 경로 표시 + AI 검색엔진이
// 페이지 위계를 이해. 모든 상세 페이지에 부착 권장.
type BreadcrumbItem = { name: string; url: string };

export function BreadcrumbSchema({ items }: { items: BreadcrumbItem[] }) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: it.name,
      item: it.url,
    })),
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }}
    />
  );
}

export function GovernmentServiceSchema({ name, description, url, provider, category }: GovernmentServiceSchemaProps) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "GovernmentService",
    name,
    description,
    url,
    serviceType: category,
    provider: {
      "@type": "GovernmentOrganization",
      name: provider,
    },
    areaServed: {
      "@type": "Country",
      name: "대한민국",
    },
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLd(schema) }}
    />
  );
}
