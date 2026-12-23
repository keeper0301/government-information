// ============================================================
// Card news v2 plan — 7 standalone Korean cards from official facts
// ============================================================

import { resolveInstagramCardHook } from "./card-hook";
import { sanitizeInstagramPolicyCopy } from "./policy-copy";
import { buildReelVideoPlan, type ReelVideoPostInput } from "./reel-video-plan";
import { CARDNEWS_CARD_COUNT, CARDNEWS_RENDER_VERSION } from "./cardnews-version";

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
const AMOUNT_RE = /(?:월\s*)?최대\s*\d[\d,.]*\s*(?:만|천|억)?\s*원|\d[\d,.]*\s*만\s*원/;
const GENERIC_FACT_RE = /본문에서|공고에서 확인|공식 모집 공고|별도 명시 없음/;
const LABEL_PREFIX_RE =
  /^(지원\s*대상|지원\s*혜택|지원\s*내용|지원\s*금액|신청\s*방법|신청\s*기간|접수\s*기간|대상|거주|소득|지역|지원|혜택|금액|기준|접수|기간|준비|신청|방법)\s*[:：]?\s*/;

export function isAiBriefing(category: string | null | undefined, title: string): boolean {
  return /(?:^|\s)AI(?:\s|$)|인공지능|생성형/.test(`${category ?? ""} ${title}`);
}

export function briefingAccent(category: string | null | undefined, title: string): { label: string; accent: string } {
  if (isAiBriefing(category, title)) {
    return { label: "keepioo AI 브리핑", accent: CORAL };
  }
  return { label: "keepioo 정책 브리핑", accent: GOLD };
}

function clamp(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}…` : clean;
}

function stripLabel(text: string): string {
  return text.replace(LABEL_PREFIX_RE, "").replace(/\s+/g, " ").trim();
}

function slideItems(body: string): string[] {
  return body
    .split("\n")
    .map((line) => stripLabel(line.replace(/\s+[—-]\s+/, " ")))
    .filter((line) => line.length >= 2 && !GENERIC_FACT_RE.test(line))
    .slice(0, 4);
}

function contentFact(content: string | null, pattern: RegExp): string | null {
  if (!content) return null;
  const lines = content
    .split(/\n+/)
    .map((line) => line.replace(/<[^>]+>/g, " ").replace(/\|/g, " ").replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 6);
  for (const line of lines) {
    if (pattern.test(line) && !GENERIC_FACT_RE.test(line)) return stripLabel(line);
  }
  return null;
}

function firstAmount(texts: Array<string | undefined>): string | undefined {
  for (const text of texts) {
    const match = text?.match(AMOUNT_RE)?.[0];
    if (match) return match.replace(/\s+/g, " ").trim();
  }
  return undefined;
}

function helplinesFrom(text: string): string[] {
  return [...new Set(text.match(HELPLINE_RE) ?? [])];
}

function fallbackItem(label: string, value: string | null | undefined, fallback: string): string {
  const clean = stripLabel(value ?? "");
  return clean ? `${label} ${clamp(clean, 42)}` : fallback;
}

function uniqueFacts(items: string[]): string[] {
  const seen: string[] = [];
  for (const item of items) {
    const clean = stripLabel(item);
    if (!clean) continue;
    if (seen.some((prev) => prev.includes(clean.slice(0, 16)) || clean.includes(prev.slice(0, 16)))) continue;
    seen.push(clean);
  }
  return seen;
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
  const reel = buildReelVideoPlan({
    slug: post.slug,
    title: display.title,
    content: post.content,
    meta_description: display.meta_description,
    category,
  });
  const eligibility = uniqueFacts([
    contentFact(post.content, /지원\s*대상|^대상|거주|무주택|소득/),
    ...slideItems(reel.slides[1]?.body ?? ""),
  ].filter((item): item is string => Boolean(item)));
  const benefits = uniqueFacts([
    contentFact(post.content, /지원\s*(혜택|내용|금액)|월\s*최대|만원/),
    ...slideItems(reel.slides[2]?.body ?? ""),
  ].filter((item): item is string => Boolean(item)));
  const apply = uniqueFacts([
    contentFact(post.content, /신청\s*방법|주민센터|방문 신청|누리집|복지로/),
    ...slideItems(reel.slides[3]?.body ?? ""),
  ].filter((item): item is string => Boolean(item)));
  const sourceText = [display.title, display.meta_description, post.content].filter(Boolean).join("\n");
  const hero = firstAmount([reel.slides[2]?.hero, ...benefits, display.meta_description ?? "", display.title]);
  const helplines = helplinesFrom(sourceText);
  const summaryItems = [
    fallbackItem("대상", eligibility[0], "대상 조건은 공식 안내에서 확인"),
    fallbackItem("지원", benefits[0] ?? hero, "지원 내용은 공식 안내에서 확인"),
    fallbackItem("신청", apply[0], "신청 방법은 공식 안내에서 확인"),
  ];
  const caveatItems = [
    "실제 자격·금액은 지역·소득·마감에 따라 달라질 수 있음",
    apply.find((item) => /마감|기간|상시/.test(item)) ?? "신청 기간과 마감은 공식 공고 기준",
    helplines.length > 0 ? `공식 문의 ${helplines.join(" · ")}` : "최종 조건은 공식 신청처에서 확인",
  ];

  const cards: CardnewsCard[] = [
    {
      index: 1,
      layout: "cover",
      eyebrow: briefingLabel,
      headline: clamp(display.title, 42),
      subline: hook.label,
      items: [],
    },
    {
      index: 2,
      layout: "metric",
      eyebrow: "핵심 내용",
      headline: hero ? "지원 규모" : "무엇이 달라지나",
      subline: clamp(benefits[0] ?? display.meta_description ?? display.title, 48),
      hero: hero ?? clamp(benefits[0] ?? "공식 지원 내용", 16),
      items: benefits.slice(0, 3),
    },
    {
      index: 3,
      layout: "checklist",
      eyebrow: "대상·조건",
      headline: "누가 해당하나",
      subline: clamp(eligibility[0] ?? "공식 안내의 대상 조건을 확인하세요.", 48),
      items: (eligibility.length > 0 ? eligibility : ["대상 조건은 공식 안내에서 확인"]).slice(0, 4),
    },
    {
      index: 4,
      layout: "point",
      eyebrow: "신청 방법",
      headline: "어디서 신청하나",
      subline: "공식 안내의 접수 경로를 확인하세요.",
      items: (apply.length > 0 ? apply : ["공식 누리집 또는 주민센터 등 안내된 접수처"]).slice(0, 4),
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
      subline: clamp(display.meta_description ?? hook.label, 48),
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
