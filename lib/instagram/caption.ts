// ============================================================
// 인스타그램 캡션 자동 생성 — card news v2
// ============================================================
// 한 줄 훅 → 빈 줄로 나눈 짧은 문단 → 이모지 핵심 사실 → 공식 출처 URL.
// 사진 출처는 넣지 않는다. 인스타 캡션 최대 2,200자.
// ============================================================

export type CaptionInput = {
  title: string;
  meta_description: string | null;
  category: string | null;
  tags: string[] | null;
  content?: string | null;
  slug?: string;
  /** keepioo 상세 페이지 URL (공식 링크가 없을 때 fallback) */
  detailUrl: string;
};

const KEEPIOO_LINK = "https://www.keepioo.com";

import {
  sanitizeInstagramPolicyTitle,
} from "./policy-copy";
import { buildCardnewsCaption } from "./cardnews-copy";

const CATEGORY_COMMENT_KEYWORDS: Record<string, string> = {
  청년: "청년지원",
  소상공인: "사장님지원",
  주거: "주거지원",
  "육아·가족": "가족지원",
  노년: "어르신지원",
  "학생·교육": "교육지원",
  문화: "문화지원",
  큐레이션: "정책정리",
};

export function resolveInstagramCommentKeyword(input: Pick<CaptionInput, "title" | "category" | "tags">): string {
  if (input.category && CATEGORY_COMMENT_KEYWORDS[input.category]) {
    return CATEGORY_COMMENT_KEYWORDS[input.category];
  }

  const tag = (input.tags ?? [])
    .map((item) => item.replace(/^#/, "").replace(/\s+/g, ""))
    .find((item) => item.length >= 2 && item.length <= 8);
  if (tag) return tag;

  const titleKeyword = sanitizeInstagramPolicyTitle(input.title)
    .replace(/20\d{2}년?/g, " ")
    .replace(/[0-9]+(?:만|천|백)?원?/g, " ")
    .split(/\s+/)
    .map((item) => item.replace(/[^가-힣A-Za-z]/g, ""))
    .find((item) => item.length >= 2 && item.length <= 8);

  return titleKeyword || "정책확인";
}

export function buildInstagramCaption(input: CaptionInput): string {
  return buildCardnewsCaption(input);
}

/**
 * 인스타 첫 게시 시 사장님이 프로필에 1회만 붙여넣을 link in bio 텍스트.
 * 캡션과 별도로 안내.
 */
export function getLinkInBioText(): string {
  return `${KEEPIOO_LINK} - 1분 자격 진단으로 정부 지원금 즉시 확인`;
}
