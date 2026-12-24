import { sanitizeInstagramPolicyTitle } from "./policy-copy";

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

export function resolveInstagramCommentKeyword(input: {
  title: string;
  category: string | null;
  tags: string[] | null;
}): string {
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

export function buildCommentDmCta(keyword: string): string {
  return [
    "저장해 두고 필요할 때 다시 보세요.",
    "해당되면 주변에도 공유해 주세요.",
    `댓글에 "${keyword}"라고 남겨 주시면 확인 포인트를 DM으로 안내합니다.`,
  ].join("\n");
}
