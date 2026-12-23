/** Storage/query version. Bump when the 7-card look or copy contract changes. */
export const CARDNEWS_RENDER_VERSION = "cardnews-v2-complete";
export const CARDNEWS_CARD_COUNT = 7;
export const CARDNEWS_CARD_INDEXES = [1, 2, 3, 4, 5, 6, 7] as const;
export type CardnewsCardIndex = (typeof CARDNEWS_CARD_INDEXES)[number];

export function isCardnewsCardIndex(value: number): value is CardnewsCardIndex {
  return CARDNEWS_CARD_INDEXES.includes(value as CardnewsCardIndex);
}

export function cardnewsImagePath(slug: string, index: number): string {
  return `/api/instagram-card/${encodeURIComponent(slug)}/${index}?v=${CARDNEWS_RENDER_VERSION}`;
}
