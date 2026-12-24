// ============================================================
// 인스타그램 캡션 자동 생성 — card news v2
// ============================================================
// 한 줄 훅 → 빈 줄로 나눈 짧은 문단 → 이모지 핵심 사실 → 저장·공유·댓글 CTA → 공식 출처 URL.
// 사진 출처는 넣지 않는다. 인스타 캡션 최대 2,200자.
// ============================================================

import { buildCardnewsCaption } from "./cardnews-copy";
import { resolveInstagramCommentKeyword } from "./comment-keyword";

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

export { resolveInstagramCommentKeyword };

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
