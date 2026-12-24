// ============================================================
// Policy card/reel photo regions — keep local posts off other-city stills
// ============================================================
// Seoul bus route boards, Namsan skyline, Bukchon, and other landmark
// stills stay on Seoul or nationwide posts. Jeju and charter-bus posts
// prefer the Jeju / Korean coach photo pool. A named non-Seoul locality
// otherwise falls back to generic Korean photos already in the library.
// ============================================================

import {
  matchesBusTransitTopic,
  matchesHighwayTollTopic,
  matchesHousingTopic,
  matchesTransportTopic,
} from "../topic-match";

export type PolicyPhotoRegion =
  | "seoul"
  | "busan"
  | "ulsan"
  | "gongju"
  | "gyeongju"
  | "jeju"
  | "generic";

const REGION_ALIASES: Array<[RegExp, string]> = [
  [/서울/, "seoul"],
  [/제주|서귀포/, "jeju"],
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
  "jeju-bus.webp": "jeju",
  "hallasan-crater.webp": "jeju",
  "jeju-yeondong.webp": "jeju",
  "jeju-yongmeori.webp": "jeju",
  "jeju-city-hall.webp": "jeju",
  "jeju-sinjeju.webp": "jeju",
  "jeju-stone-park.webp": "jeju",
  "housing-apartments.webp": "generic",
  "rural-trip.webp": "generic",
  "korea-charter-buses.webp": "generic",
  "korea-highway.webp": "generic",
  "daejeon-market-fabric.webp": "generic",
  "daejeon-market-stall.webp": "generic",
  "daejeon-market-hall.webp": "generic",
  "daejeon-market-seafood.webp": "generic",
  "daejeon-market-signs.webp": "generic",
  "daejeon-market-aerial.webp": "generic",
  "gwangjang-jeon.webp": "generic",
  "gwangjang-market.webp": "generic",
  "daejeon-expo-drum.webp": "generic",
  "daejeon-expo-bridge.webp": "generic",
  "seoul-coex.webp": "generic",
  "busan-container.webp": "generic",
  "busan-ferry.webp": "generic",
  "busan-port.webp": "generic",
  "korea-garden-path.webp": "generic",
  "korea-coast-road.webp": "generic",
  "korea-coast-road-2.webp": "generic",
  "korea-coast-road-3.webp": "generic",
};

export const MARKET_PHOTO_FILES = [
  "daejeon-market-fabric.webp",
  "daejeon-market-stall.webp",
  "daejeon-market-hall.webp",
  "daejeon-market-seafood.webp",
  "daejeon-market-signs.webp",
  "daejeon-market-aerial.webp",
  "gwangjang-jeon.webp",
  "gwangjang-market.webp",
] as const;

export const EXHIBITION_PHOTO_FILES = [
  "daejeon-expo-drum.webp",
  "daejeon-expo-bridge.webp",
  "seoul-coex.webp",
] as const;

export const EXPORT_PHOTO_FILES = [
  "busan-container.webp",
  "busan-ferry.webp",
  "busan-port.webp",
  "korea-coast-road.webp",
  "korea-coast-road-2.webp",
  "korea-coast-road-3.webp",
  "korea-garden-path.webp",
] as const;

export const GENERIC_POLICY_PHOTO_FILES = [
  "korea-garden-path.webp",
  "rural-trip.webp",
  "daejeon-market-hall.webp",
  "daejeon-expo-drum.webp",
  "korea-coast-road.webp",
] as const;

export const HOUSING_PHOTO_FILES = [
  "housing-apartments.webp",
  "bukchon.webp",
  "seoul-city.webp",
  "korea-garden-path.webp",
] as const;

export const JEJU_PLACE_PHOTO_FILES = [
  "hallasan-crater.webp",
  "jeju-yeondong.webp",
  "jeju-sinjeju.webp",
  "jeju-city-hall.webp",
  "jeju-yongmeori.webp",
  "jeju-stone-park.webp",
] as const;

export const JEJU_TRANSPORT_PHOTO_FILES = [
  "jeju-bus.webp",
  "korea-charter-buses.webp",
  "jeju-yeondong.webp",
  "korea-highway.webp",
  "hallasan-crater.webp",
  "jeju-yongmeori.webp",
  "jeju-sinjeju.webp",
] as const;

export const CHARTER_BUS_PHOTO_FILES = [
  "korea-charter-buses.webp",
  "korea-highway.webp",
  "seoul-bus.webp",
] as const;

export const HIGHWAY_PHOTO_FILES = [
  "hipass.webp",
  "korea-highway.webp",
  "korea-charter-buses.webp",
] as const;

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
  if (photoRegion === "jeju") return policyRegion === "jeju";
  if (!policyRegion) return true;
  return photoRegion === policyRegion;
}

export function photoFileName(file: string): string {
  return file.split("/").pop() ?? file;
}

export function orderPhotoFilesByRecentUse(pool: string[], recentFiles: string[]): string[] {
  const lastUsed = new Map<string, number>();
  recentFiles.forEach((file, index) => {
    lastUsed.set(photoFileName(file), index);
  });
  const unused: string[] = [];
  const used: string[] = [];
  for (const file of pool) {
    if (lastUsed.has(photoFileName(file))) used.push(file);
    else unused.push(file);
  }
  used.sort((left, right) => (lastUsed.get(photoFileName(left)) ?? 0) - (lastUsed.get(photoFileName(right)) ?? 0));
  return [...unused, ...used];
}

export function matchesExhibitionExportTopic(text: string): boolean {
  return /전시|박람회|BIXPO|홍보관|컨벤션|엑스포|\bCOEX\b|코엑스|\bWHX\b|두바이|수출|글로벌/.test(text);
}

export function matchesMarketBusinessTopic(text: string): boolean {
  return /소상공|자영|사업자|창업|시장|정책자금|임차료|점포|팝업|판매전|양조/.test(text);
}

export function policyPhotoHaystack(input: { title: string; category: string | null }): string {
  return `${input.category ?? ""} ${input.title}`;
}

export function preferredPolicyPhotoFiles(
  input: { title: string; category: string | null },
  topicFiles: string[],
): string[] {
  const haystack = policyPhotoHaystack(input);
  const region = detectPolicyRegion(haystack);
  const bus = matchesBusTransitTopic(haystack);
  const highway = matchesHighwayTollTopic(haystack);
  const transport = bus || highway || matchesTransportTopic(haystack);

  if (region === "jeju") {
    return [...(transport ? JEJU_TRANSPORT_PHOTO_FILES : JEJU_PLACE_PHOTO_FILES)];
  }
  if (bus) {
    const files: string[] = ["korea-charter-buses.webp", "korea-highway.webp"];
    if (!region || region === "seoul") files.unshift("seoul-bus.webp");
    return files;
  }
  if (highway) return [...HIGHWAY_PHOTO_FILES];
  if (matchesExhibitionExportTopic(haystack)) {
    if (/전시|박람회|BIXPO|홍보관|컨벤션|엑스포|\bCOEX\b|코엑스/.test(haystack)) {
      return [...EXHIBITION_PHOTO_FILES, ...EXPORT_PHOTO_FILES];
    }
    return [...EXPORT_PHOTO_FILES, ...EXHIBITION_PHOTO_FILES];
  }
  if (matchesMarketBusinessTopic(haystack)) return [...MARKET_PHOTO_FILES];
  if (matchesHousingTopic(haystack)) return [...HOUSING_PHOTO_FILES];
  return topicFiles;
}

export function fallbackPolicyPhotoFiles(input: { title: string; category: string | null }): string[] {
  const haystack = policyPhotoHaystack(input);
  const region = detectPolicyRegion(haystack);
  if (region === "jeju") {
    const transport = matchesBusTransitTopic(haystack) || matchesHighwayTollTopic(haystack) || matchesTransportTopic(haystack);
    return [...(transport ? JEJU_TRANSPORT_PHOTO_FILES : JEJU_PLACE_PHOTO_FILES)];
  }
  if (matchesBusTransitTopic(haystack) || matchesHighwayTollTopic(haystack) || matchesTransportTopic(haystack)) {
    return ["korea-charter-buses.webp", "korea-highway.webp"];
  }
  if (matchesHousingTopic(haystack)) return [...HOUSING_PHOTO_FILES];
  return [
    ...GENERIC_POLICY_PHOTO_FILES,
    ...MARKET_PHOTO_FILES,
    ...EXHIBITION_PHOTO_FILES,
    ...EXPORT_PHOTO_FILES,
    "seoul-city.webp",
    "bukchon.webp",
    "sarangchae.webp",
    "deoksugung.webp",
    "national-library.webp",
    "palace-museum.webp",
    "seongjeonggak.webp",
    "busan-campus.webp",
    "school-gate.webp",
    "gongsanseong.webp",
    "bulguksa.webp",
  ];
}

export function selectRegionSafePhotoFiles(
  preferred: string[],
  input: { title: string; category: string | null },
  fallback: readonly string[] = GENERIC_POLICY_PHOTO_FILES,
): string[] {
  const haystack = policyPhotoHaystack(input);
  const policyRegion = detectPolicyRegion(haystack);
  const selected: string[] = [];
  for (const file of preferred) {
    if (!photoFitsPolicyRegion(file, policyRegion)) continue;
    if (selected.includes(file)) continue;
    selected.push(file);
  }
  for (const file of fallback) {
    if (!photoFitsPolicyRegion(file, policyRegion)) continue;
    if (selected.includes(file)) continue;
    selected.push(file);
  }
  return selected;
}

export function distributePhotoFiles(files: string[], count: number): string[] {
  if (files.length === 0) return [];
  const total = Math.max(1, count);
  const picked: string[] = [];
  for (let index = 0; index < total; index += 1) {
    picked.push(files[index % files.length]);
  }
  return picked;
}
