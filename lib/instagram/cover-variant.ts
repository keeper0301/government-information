// ============================================================
// Cover hook A/B variants — amount / target / deadline
// ============================================================
// Pure selection so weekly insight weights can be swapped later
// without changing publish or render code.
// ============================================================

export type CoverVariant = "amount" | "target" | "deadline";

export type CoverVariantWeights = Record<CoverVariant, number>;

export const DEFAULT_COVER_VARIANT_WEIGHTS: CoverVariantWeights = {
  amount: 1,
  target: 1,
  deadline: 1,
};

const AMOUNT_RE = /\d[\d,.]*\s*(?:만|천|억)?\s*원|최대|지원금|수당|축하금/;
const TARGET_RE = /청년|소상공|어르신|노인|학생|대상|거주|사업자|출산|무주택/;
const DEADLINE_RE = /마감|까지|기간|분기|접수|모집|상시|\d{1,2}월/;

export function eligibleCoverVariants(input: {
  title: string;
  meta_description?: string | null;
  category?: string | null;
  content?: string | null;
}): CoverVariant[] {
  const text = `${input.category ?? ""} ${input.title} ${input.meta_description ?? ""} ${input.content ?? ""}`;
  const eligible: CoverVariant[] = [];
  if (AMOUNT_RE.test(text)) eligible.push("amount");
  if (TARGET_RE.test(text) || Boolean(input.category)) eligible.push("target");
  if (DEADLINE_RE.test(text)) eligible.push("deadline");
  return eligible.length > 0 ? eligible : ["target"];
}

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function selectCoverVariant(
  input: {
    slug?: string;
    title: string;
    meta_description?: string | null;
    category?: string | null;
    content?: string | null;
  },
  weights: CoverVariantWeights = DEFAULT_COVER_VARIANT_WEIGHTS,
): CoverVariant {
  const eligible = eligibleCoverVariants(input);
  const weighted = eligible
    .map((variant) => ({ variant, weight: Math.max(0, weights[variant] ?? 0) }))
    .filter((row) => row.weight > 0);
  const pool = weighted.length > 0 ? weighted : eligible.map((variant) => ({ variant, weight: 1 }));
  const total = pool.reduce((sum, row) => sum + row.weight, 0);
  let cursor = hashSeed(`${input.slug ?? ""}|${input.title}`) % Math.max(1, Math.round(total * 1000));
  for (const row of pool) {
    cursor -= Math.round(row.weight * 1000);
    if (cursor < 0) return row.variant;
  }
  return pool[pool.length - 1]?.variant ?? "target";
}

export function coverVariantCopy(input: {
  variant: CoverVariant;
  title: string;
  category: string | null;
  hero?: string | null;
  audience?: string | null;
  deadline?: string | null;
  fallbackSubline: string;
}): { headline: string; subline: string } {
  if (input.variant === "amount") {
    return {
      headline: input.title,
      subline: input.hero ? `${input.hero} 지원부터 확인하세요` : "지원 금액부터 확인하세요",
    };
  }
  if (input.variant === "deadline") {
    return {
      headline: input.title,
      subline: "신청 마감·일정부터 확인하세요",
    };
  }
  if (input.variant === "target") {
    return {
      headline: input.title,
      subline: "대상 조건부터 확인하세요",
    };
  }
  return { headline: input.title, subline: input.fallbackSubline };
}
