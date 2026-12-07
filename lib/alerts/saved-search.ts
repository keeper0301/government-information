import { normalizePublicRegionValue } from "@/lib/region-display";
import { AGE_TAGS, BENEFIT_TAGS, PUBLIC_REGION_TAGS } from "@/lib/tags/taxonomy";

export function savedSearchAlertDraft(params: Record<string, string | string[] | undefined>) {
  if (params.from !== "saved-search") return null;
  const read = (key: string) => typeof params[key] === "string" ? params[key].trim() : "";
  const region = read("region");
  const age = read("age");
  const category = read("category");
  const target = read("target");
  const keyword = read("q");
  const regionTags = PUBLIC_REGION_TAGS.filter(tag => tag === normalizePublicRegionValue(region));
  const ageTags = AGE_TAGS.filter(tag => tag === age);
  const benefitTags = BENEFIT_TAGS.filter(tag => tag === category);
  const ignored = [
    region && !regionTags.length ? "지역" : "",
    age && !ageTags.length ? "연령" : "",
    category && !benefitTags.length ? "분야" : "",
    target && target !== "전체" ? "대상" : "",
  ].filter(Boolean);
  return { regionTags, ageTags, benefitTags, keyword: keyword.slice(0, 100), ignored };
}
