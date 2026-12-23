// ============================================================
// Card news v2 plan — 7 standalone Korean cards from official facts
// ============================================================

import { resolveInstagramCardHook } from "./card-hook";
import { sanitizeInstagramPolicyCopy } from "./policy-copy";
import { type ReelVideoPostInput } from "./reel-video-plan";
import { CARDNEWS_CARD_COUNT, CARDNEWS_RENDER_VERSION } from "./cardnews-version";
import {
  clampCardText,
  extractCardnewsFacts,
  isNonFactCardText,
  pickCardnewsHero,
  stripCardLabel,
} from "./cardnews-facts";

export type CardnewsLayout = "cover" | "metric" | "checklist" | "point" | "outro";

export type CardnewsPostInput = ReelVideoPostInput & {
  tags?: string[] | null;
};

export type CardnewsCard = {
  index: number;
  layout: CardnewsLayout;
  eyebrow: string;
  headline: string;
  subline: string;
  hero?: string;
  items: string[];
};

export type CardnewsPlan = {
  version: typeof CARDNEWS_RENDER_VERSION;
  briefingLabel: string;
  accent: string;
  cards: CardnewsCard[];
};

const GOLD = "#FFD54F";
const CORAL = "#FF7A6E";
const HELPLINE_RE = /\b(1350|1357|1533-0100|132)\b/g;

export function isAiBriefing(category: string | null | undefined, title: string): boolean {
  return /(?:^|\s)AI(?:\s|$)|인공지능|생성형/.test(`${category ?? ""} ${title}`);
}

export function briefingAccent(category: string | null | undefined, title: string): { label: string; accent: string } {
  if (isAiBriefing(category, title)) {
    return { label: "keepioo AI 브리핑", accent: CORAL };
  }
  return { label: "keepioo 정책 브리핑", accent: GOLD };
}

function helplinesFrom(text: string): string[] {
  return [...new Set(text.match(HELPLINE_RE) ?? [])];
}

function cardItems(items: string[], fallback: string, max = 48): string[] {
  const usable = items
    .map((item) => stripCardLabel(item))
    .filter((item) => item && !isNonFactCardText(item))
    .map((item) => clampCardText(item, max));
  return (usable.length > 0 ? usable : [fallback]).slice(0, 4);
}

function summaryItem(label: string, value: string | undefined, fallback: string): string {
  const clean = value ? stripCardLabel(value) : "";
  if (!clean || isNonFactCardText(clean)) return fallback;
  const withoutDup = clean.replace(new RegExp(`^${label}\\s+`), "").trim();
  return `${label} ${clampCardText(withoutDup, 42)}`;
}

export function buildCardnewsPlan(post: CardnewsPostInput): CardnewsPlan {
  const display = sanitizeInstagramPolicyCopy({
    title: post.title,
    meta_description: post.meta_description,
  });
  const category = post.category ?? "정책";
  const { label: briefingLabel, accent } = briefingAccent(category, display.title);
  const hook = resolveInstagramCardHook({
    title: display.title,
    description: display.meta_description,
    category,
  });
  const facts = extractCardnewsFacts({
    title: display.title,
    content: post.content,
    meta_description: display.meta_description,
  });
  const eligibility = facts.eligibility;
  const benefits = facts.benefits;
  const apply = facts.apply;
  const sourceText = [display.title, display.meta_description, post.content].filter(Boolean).join("\n");
  const hero = pickCardnewsHero(benefits, [display.meta_description, display.title]);
  const helplines = helplinesFrom(sourceText);
  const summaryItems = [
    summaryItem("대상", eligibility[0], "대상 조건은 공식 안내에서 확인"),
    summaryItem("지원", benefits[0] ?? hero, "지원 내용은 공식 안내에서 확인"),
    summaryItem("신청", apply[0], "신청 방법은 공식 안내에서 확인"),
  ];
  const caveatItems = [
    "실제 자격·금액은 지역·소득·마감에 따라 달라질 수 있음",
    apply.find((item) => /마감|기간|상시/.test(item)) ?? "신청 기간과 마감은 공식 공고 기준",
    helplines.length > 0 ? `공식 문의 ${helplines.join(" · ")}` : "최종 조건은 공식 신청처에서 확인",
  ];

  const metricFallback = hero ?? benefits[0] ?? "공식 지원 내용";
  const cards: CardnewsCard[] = [
    {
      index: 1,
      layout: "cover",
      eyebrow: briefingLabel,
      headline: clampCardText(display.title, 42),
      subline: hook.label,
      items: [],
    },
    {
      index: 2,
      layout: "metric",
      eyebrow: "핵심 내용",
      headline: hero ? "지원 규모" : "무엇이 달라지나",
      subline: clampCardText(benefits[0] ?? display.meta_description ?? display.title, 48),
      hero: hero ?? clampCardText(metricFallback, 16),
      items: cardItems(benefits.slice(0, 3), metricFallback),
    },
    {
      index: 3,
      layout: "checklist",
      eyebrow: "대상·조건",
      headline: "누가 해당하나",
      subline: clampCardText(eligibility[0] ?? "공식 안내의 대상 조건을 확인하세요.", 48),
      items: cardItems(eligibility, "대상 조건은 공식 안내에서 확인"),
    },
    {
      index: 4,
      layout: "point",
      eyebrow: "신청 방법",
      headline: "어디서 신청하나",
      subline: "공식 안내의 접수 경로를 확인하세요.",
      items: cardItems(apply, "공식 누리집 또는 주민센터 등 안내된 접수처"),
    },
    {
      index: 5,
      layout: "point",
      eyebrow: "주의사항",
      headline: "신청 전에 볼 점",
      subline: "조건이 맞아도 기간·서류가 빠지면 접수가 안 될 수 있습니다.",
      items: caveatItems,
    },
    {
      index: 6,
      layout: "checklist",
      eyebrow: "저장 요약",
      headline: "한눈에 다시 보기",
      subline: clampCardText(display.meta_description ?? hook.label, 48),
      items: summaryItems,
    },
    {
      index: 7,
      layout: "outro",
      eyebrow: briefingLabel,
      headline: "저장하고 필요할 때 다시 보세요",
      subline: "같은 조건의 가족·지인에게 공유해 주세요.",
      items: ["저장", "공유", "@keepioo_official 팔로우"],
    },
  ];

  if (cards.length !== CARDNEWS_CARD_COUNT) {
    throw new Error("card news plan must contain 7 cards");
  }
  return { version: CARDNEWS_RENDER_VERSION, briefingLabel, accent, cards };
}
