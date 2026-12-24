// ============================================================
// Comment → DM CTA — short keyword line for card 7 and captions
// ============================================================

import { resolveInstagramCommentKeyword } from "./comment-keyword";

export type CardnewsCta = {
  keyword: string;
  cardLine: string;
  captionLine: string;
  site: "keepioo.com";
};

export function resolveCardnewsCta(input: {
  title: string;
  category: string | null;
  tags?: string[] | null;
}): CardnewsCta {
  const keyword = resolveInstagramCommentKeyword({
    title: input.title,
    category: input.category,
    tags: input.tags ?? null,
  });
  return {
    keyword,
    cardLine: `댓글 '${keyword}' → DM 링크`,
    captionLine: `댓글에 '${keyword}' 남기면 맞춤 정책 링크를 DM으로 보내드려요`,
    site: "keepioo.com",
  };
}
