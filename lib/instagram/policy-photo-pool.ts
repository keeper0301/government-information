// ============================================================
// Policy card/reel photo regions — keep local posts off other-city stills
// ============================================================
// City landmark stills stay on matching city posts only. Nationwide posts
// and named localities without a local pool fall back to generic Korean
// photos already in the library. Jeju posts prefer the Jeju photo pool.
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
  | "daegu"
  | "gwangju"
  | "daejeon"
  | "ulsan"
  | "gongju"
  | "gyeongju"
  | "goyang"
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
  [/고양|킨텍스|\bKINTEX\b/i, "goyang"],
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
  "daejeon-market-fabric.webp": "daejeon",
  "daejeon-market-stall.webp": "daejeon",
  "daejeon-market-hall.webp": "daejeon",
  "daejeon-market-seafood.webp": "daejeon",
  "daejeon-market-signs.webp": "daejeon",
  "daejeon-market-aerial.webp": "daejeon",
  "gwangjang-jeon.webp": "seoul",
  "gwangjang-market.webp": "seoul",
  "daejeon-expo-drum.webp": "daejeon",
  "daejeon-expo-bridge.webp": "daejeon",
  "seoul-coex.webp": "seoul",
  "busan-container.webp": "busan",
  "busan-ferry.webp": "busan",
  "busan-port.webp": "busan",
  "korea-garden-path.webp": "generic",
  "korea-coast-road.webp": "generic",
  "korea-coast-road-2.webp": "generic",
  "korea-coast-road-3.webp": "generic",
  "daegu-chilseong-alley.webp": "daegu",
  "daegu-chilseong-night.webp": "daegu",
  "daegu-myeongdeok-market.webp": "daegu",
  "daegu-yangnyeong-market.webp": "daegu",
  "daegu-chimac-festival.webp": "daegu",
  "daegu-dongdaegu-night.webp": "daegu",
  "daegu-apsan-view.webp": "daegu",
  "busan-gukje-market.webp": "busan",
  "busan-gukje-market-2.webp": "busan",
  "busan-jagalchi.webp": "busan",
  "busan-bexco-inside.webp": "busan",
  "busan-gwangan-night.webp": "busan",
  "gwangju-yangdong-market.webp": "gwangju",
  "gwangju-station-taxi.webp": "gwangju",
  "gwangju-skyline.webp": "gwangju",
  "daejeon-night.webp": "daejeon",
  "daejeon-hanbit-night.webp": "daejeon",
  "daejeon-railway-market.webp": "daejeon",
  "seoul-mangwon-market.webp": "seoul",
  "seoul-market-food.webp": "seoul",
  "seoul-insadong-lanterns.webp": "seoul",
  "korea-hanmi-factory.webp": "generic",
  "korea-hanok-house.webp": "generic",
  "goyang-kintex-station.webp": "goyang",
  "jeju-dongmun-market.webp": "jeju",
  "jeju-jungang-mall.webp": "jeju",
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
  "seoul-mangwon-market.webp",
  "seoul-market-food.webp",
  "daegu-yangnyeong-market.webp",
  "daegu-chilseong-alley.webp",
  "daegu-myeongdeok-market.webp",
  "daegu-chilseong-night.webp",
  "busan-gukje-market.webp",
  "busan-gukje-market-2.webp",
  "gwangju-yangdong-market.webp",
  "daejeon-railway-market.webp",
  "jeju-dongmun-market.webp",
  "jeju-jungang-mall.webp",
] as const;

export const EXHIBITION_PHOTO_FILES = [
  "daejeon-expo-drum.webp",
  "daejeon-expo-bridge.webp",
  "seoul-coex.webp",
  "busan-bexco-inside.webp",
  "goyang-kintex-station.webp",
  "daejeon-hanbit-night.webp",
] as const;

export const EXPORT_PHOTO_FILES = [
  "busan-container.webp",
  "busan-ferry.webp",
  "busan-port.webp",
  "busan-jagalchi.webp",
  "korea-hanmi-factory.webp",
  "korea-coast-road.webp",
  "korea-coast-road-2.webp",
  "korea-coast-road-3.webp",
  "korea-garden-path.webp",
] as const;

export const FESTIVAL_PHOTO_FILES = [
  "daegu-chimac-festival.webp",
  "daegu-chilseong-night.webp",
  "seoul-insadong-lanterns.webp",
  "daejeon-hanbit-night.webp",
  "busan-gwangan-night.webp",
] as const;

export const DAEGU_PHOTO_FILES = [
  "daegu-apsan-view.webp",
  "daegu-dongdaegu-night.webp",
  "daegu-yangnyeong-market.webp",
  "daegu-chilseong-alley.webp",
  "daegu-chimac-festival.webp",
  "daegu-myeongdeok-market.webp",
  "daegu-chilseong-night.webp",
] as const;

export const BUSAN_PHOTO_FILES = [
  "busan-gwangan-night.webp",
  "busan-jagalchi.webp",
  "busan-bexco-inside.webp",
  "busan-gukje-market.webp",
  "busan-gukje-market-2.webp",
  "busan-port.webp",
  "busan-container.webp",
  "busan-ferry.webp",
] as const;

export const GWANGJU_PHOTO_FILES = [
  "gwangju-skyline.webp",
  "gwangju-yangdong-market.webp",
  "gwangju-station-taxi.webp",
] as const;

export const DAEJEON_PHOTO_FILES = [
  "daejeon-night.webp",
  "daejeon-hanbit-night.webp",
  "daejeon-railway-market.webp",
  "daejeon-expo-drum.webp",
  "daejeon-expo-bridge.webp",
  "daejeon-market-hall.webp",
  "daejeon-market-fabric.webp",
  "daejeon-market-stall.webp",
  "daejeon-market-seafood.webp",
  "daejeon-market-signs.webp",
  "daejeon-market-aerial.webp",
] as const;

export const GENERIC_POLICY_PHOTO_FILES = [
  "korea-garden-path.webp",
  "rural-trip.webp",
  "korea-coast-road.webp",
  "korea-coast-road-2.webp",
  "korea-coast-road-3.webp",
  "korea-hanmi-factory.webp",
  "korea-hanok-house.webp",
] as const;

export const GOYANG_PHOTO_FILES = [
  "goyang-kintex-station.webp",
] as const;

export const HOUSING_PHOTO_FILES = [
  "housing-apartments.webp",
  "bukchon.webp",
  "seoul-city.webp",
  "korea-garden-path.webp",
] as const;

export const JEJU_MARKET_PHOTO_FILES = [
  "jeju-dongmun-market.webp",
  "jeju-jungang-mall.webp",
] as const;

export const JEJU_PLACE_PHOTO_FILES = [
  "hallasan-crater.webp",
  "jeju-yeondong.webp",
  "jeju-sinjeju.webp",
  "jeju-city-hall.webp",
  "jeju-yongmeori.webp",
  "jeju-stone-park.webp",
  "jeju-dongmun-market.webp",
  "jeju-jungang-mall.webp",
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
  if (!policyRegion) return false;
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

export function matchesFestivalTopic(text: string): boolean {
  return /축제|페스티벌|야시장|플리마켓|등축제|연등/.test(text);
}

export function regionPlacePhotoFiles(region: string | null): string[] {
  if (region === "daegu") return [...DAEGU_PHOTO_FILES];
  if (region === "busan") return [...BUSAN_PHOTO_FILES];
  if (region === "gwangju") return [...GWANGJU_PHOTO_FILES];
  if (region === "daejeon") return [...DAEJEON_PHOTO_FILES];
  if (region === "goyang") return [...GOYANG_PHOTO_FILES];
  if (region === "jeju") return [...JEJU_PLACE_PHOTO_FILES];
  return [];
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
    if (transport) return [...JEJU_TRANSPORT_PHOTO_FILES];
    if (matchesMarketBusinessTopic(haystack)) {
      return [...JEJU_MARKET_PHOTO_FILES, ...JEJU_PLACE_PHOTO_FILES];
    }
    return [...JEJU_PLACE_PHOTO_FILES];
  }
  if (bus) {
    const files: string[] = ["korea-charter-buses.webp", "korea-highway.webp"];
    if (!region || region === "seoul") files.unshift("seoul-bus.webp");
    return files;
  }
  if (highway) return [...HIGHWAY_PHOTO_FILES];
  if (matchesExhibitionExportTopic(haystack)) {
    const local = regionPlacePhotoFiles(region);
    if (/전시|박람회|BIXPO|홍보관|컨벤션|엑스포|\bCOEX\b|코엑스/.test(haystack)) {
      return [...local, ...EXHIBITION_PHOTO_FILES, ...EXPORT_PHOTO_FILES];
    }
    return [...local, ...EXPORT_PHOTO_FILES, ...EXHIBITION_PHOTO_FILES];
  }
  if (matchesMarketBusinessTopic(haystack)) {
    return [...regionPlacePhotoFiles(region), ...MARKET_PHOTO_FILES];
  }
  if (matchesFestivalTopic(haystack)) {
    return [...regionPlacePhotoFiles(region), ...FESTIVAL_PHOTO_FILES, ...MARKET_PHOTO_FILES];
  }
  if (matchesHousingTopic(haystack)) return [...HOUSING_PHOTO_FILES];
  const local = regionPlacePhotoFiles(region);
  if (local.length > 0) return [...local, ...topicFiles];
  return topicFiles;
}

export function fallbackPolicyPhotoFiles(input: { title: string; category: string | null }): string[] {
  const haystack = policyPhotoHaystack(input);
  const region = detectPolicyRegion(haystack);
  if (region === "jeju") {
    const transport = matchesBusTransitTopic(haystack) || matchesHighwayTollTopic(haystack) || matchesTransportTopic(haystack);
    if (transport) return [...JEJU_TRANSPORT_PHOTO_FILES];
    if (matchesMarketBusinessTopic(haystack)) {
      return [...JEJU_MARKET_PHOTO_FILES, ...JEJU_PLACE_PHOTO_FILES];
    }
    return [...JEJU_PLACE_PHOTO_FILES];
  }
  if (matchesBusTransitTopic(haystack) || matchesHighwayTollTopic(haystack) || matchesTransportTopic(haystack)) {
    return ["korea-charter-buses.webp", "korea-highway.webp"];
  }
  if (matchesHousingTopic(haystack)) return [...HOUSING_PHOTO_FILES, ...GENERIC_POLICY_PHOTO_FILES];
  const local = regionPlacePhotoFiles(region);
  return [
    ...local,
    ...GENERIC_POLICY_PHOTO_FILES,
    ...FESTIVAL_PHOTO_FILES,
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
