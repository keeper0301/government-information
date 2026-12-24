// ============================================================
// Cover A/B hook variants — recorded on publish logs, no schema change
// ============================================================
// Variant is stable per slug so the same post always renders the same
// cover. Copy stays short enough for the 1-line cover subline.
// ============================================================

export type CoverHookVariant = "benefit" | "deadline" | "checklist";

export const COVER_HOOK_VARIANTS: CoverHookVariant[] = ["benefit", "deadline", "checklist"];

export type CoverAbHook = {
  variant: CoverHookVariant;
  label: string;
};

const BENEFIT_RE = /금액|만원|원\b|최대|한도|지원금|축하금|수당|임차료|바우처/;
const DEADLINE_RE = /마감|기간|까지|접수|모집|분기|상시/;

function hashSlug(slug: string): number {
  let hash = 2166136261;
  for (let i = 0; i < slug.length; i += 1) {
    hash ^= slug.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function resolveCoverHookVariant(slug: string | null | undefined): CoverHookVariant {
  const key = (slug ?? "").trim() || "cover";
  return COVER_HOOK_VARIANTS[hashSlug(key) % COVER_HOOK_VARIANTS.length];
}

function audiencePrefix(input: { title: string; description?: string | null; category?: string | null }): string {
  const text = `${input.category ?? ""} ${input.title} ${input.description ?? ""}`;
  if (/소상공인|자영업|사업자/.test(text)) return "사장님이면 저장";
  if (/청년|청소년|학생|대학생/.test(text)) return "청년·학생에게 공유";
  if (/월세|전세|주거|임대/.test(text) && !/전세버스/.test(text)) return "월세·전세 보는 사람 저장";
  return "저장";
}

export function resolveCoverAbHook(input: {
  slug?: string | null;
  title: string;
  description?: string | null;
  category?: string | null;
}): CoverAbHook {
  const variant = resolveCoverHookVariant(input.slug);
  const prefix = audiencePrefix(input);
  const text = `${input.category ?? ""} ${input.title} ${input.description ?? ""}`;

  if (variant === "benefit") {
    const benefitCue = BENEFIT_RE.test(text) ? "지원 내용 먼저" : "해당 혜택 먼저";
    return { variant, label: `${prefix} · ${benefitCue}` };
  }
  if (variant === "deadline") {
    const deadlineCue = DEADLINE_RE.test(text) ? "기간·마감 먼저" : "신청 기간 먼저";
    return { variant, label: `${prefix} · ${deadlineCue}` };
  }
  return { variant, label: `${prefix} · 대상/기간/신청처 체크` };
}
