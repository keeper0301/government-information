// ============================================================
// Policy card/reel photo regions — keep local posts off other-city stills
// ============================================================
// Seoul bus route boards, Namsan skyline, Bukchon, and other landmark
// stills stay on Seoul or nationwide posts. A named non-Seoul locality
// falls back to generic Korean photos already in the news library.
// ============================================================

export type PolicyPhotoRegion =
  | "seoul"
  | "busan"
  | "ulsan"
  | "gongju"
  | "gyeongju"
  | "generic";

const REGION_ALIASES: Array<[RegExp, string]> = [
  [/서울/, "seoul"],
  [/제주/, "jeju"],
  [/부산/, "busan"],
  [/대구/, "daegu"],
  [/인천/, "incheon"],
  [/광주/, "gwangju"],
  [/대전/, "daejeon"],
  [/울산/, "ulsan"],
  [/세종/, "sejong"],
  [/강릉/, "gangneung"],
  [/양양/, "yangyang"],
  [/보은/, "boeun"],
  [/경주/, "gyeongju"],
  [/공주/, "gongju"],
  [/가평/, "gapyeong"],
];

const PHOTO_REGION: Record<string, PolicyPhotoRegion> = {
  "seoul-bus.webp": "seoul",
  "seoul-city.webp": "seoul",
  "bukchon.webp": "seoul",
  "deoksugung.webp": "seoul",
  "sarangchae.webp": "seoul",
  "palace-museum.webp": "seoul",
  "seongjeonggak.webp": "seoul",
  "national-library.webp": "seoul",
  "hipass.webp": "seoul",
  "busan-campus.webp": "busan",
  "school-gate.webp": "ulsan",
  "gongsanseong.webp": "gongju",
  "bulguksa.webp": "gyeongju",
  "housing-apartments.webp": "generic",
  "rural-trip.webp": "generic",
};

export const GENERIC_POLICY_PHOTO_FILES = ["housing-apartments.webp", "rural-trip.webp"] as const;

export function detectPolicyRegion(text: string): string | null {
  for (const [pattern, region] of REGION_ALIASES) {
    if (pattern.test(text)) return region;
  }
  const local = text.match(/([가-힣]{2,5}(?:특별자치도|특별시|광역시|시|군))/);
  return local?.[1] ?? null;
}

export function photoRegionOf(file: string): PolicyPhotoRegion {
  const base = file.split("/").pop() ?? file;
  return PHOTO_REGION[base] ?? "generic";
}

export function photoFitsPolicyRegion(file: string, policyRegion: string | null): boolean {
  const photoRegion = photoRegionOf(file);
  if (photoRegion === "generic") return true;
  if (!policyRegion) return true;
  return photoRegion === policyRegion;
}

export function selectRegionSafePhotoFiles(
  preferred: string[],
  input: { title: string; category: string | null },
): string[] {
  const haystack = `${input.category ?? ""} ${input.title}`;
  const policyRegion = detectPolicyRegion(haystack);
  const selected: string[] = [];
  for (const file of preferred) {
    if (!photoFitsPolicyRegion(file, policyRegion)) continue;
    if (selected.includes(file)) continue;
    selected.push(file);
  }
  if (selected.length >= 2) return selected;
  for (const file of GENERIC_POLICY_PHOTO_FILES) {
    if (!photoFitsPolicyRegion(file, policyRegion)) continue;
    if (selected.includes(file)) continue;
    selected.push(file);
  }
  return selected;
}
