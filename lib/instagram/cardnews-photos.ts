// ============================================================
// Card news v2 photo picker — Korean place photos, no credits
// ============================================================
// Prefer first-party Korean street/market/transit/office/daily stills.
// Exclude overseas stock, identifiable faces, and shop signs with phone
// numbers. Photo credits never leave this module.
// Transport stills stay on transport topics only.
// Apartment stills stay on housing topics only.
// jeongeup-market / dongnae stay blocked: identifiable faces remain after phone blur.
// ============================================================

import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  matchesBusTransitTopic,
  matchesHighwayTollTopic,
  matchesHousingTopic,
  matchesTransportTopic,
} from "../topic-match";
import {
  distributePhotoFiles,
  fallbackPolicyPhotoFiles,
  matchesExhibitionExportTopic,
  matchesFestivalTopic,
  matchesMarketBusinessTopic,
  orderPhotoFilesByRecentUse,
  photoFileName,
  preferredPolicyPhotoFiles,
  selectRegionSafePhotoFiles,
  EXHIBITION_PHOTO_FILES,
  EXPORT_PHOTO_FILES,
  FESTIVAL_PHOTO_FILES,
  HOUSING_PHOTO_FILES,
  MARKET_PHOTO_FILES,
} from "./policy-photo-pool";

export type CardnewsPhoto = {
  filePath: string;
  topic: string;
};

const PHOTO_ROOTS = [
  join(process.cwd(), "public", "images", "news"),
  join("/var/task", "public", "images", "news"),
];

export const CARDNEWS_BLOCKED_PHOTO_RE =
  /tour-guide|vaccination|calculator|dog\.webp|pregnancy|child-blocks|hanbok|jeongeup-market|dongnae|mobile-chat|solar-panels|education-books|hangul/i;

const TOPIC_PHOTOS: Array<{ topic: string; match: (text: string) => boolean; files: string[] }> = [
  { topic: "highway", match: matchesHighwayTollTopic, files: ["hipass.webp", "korea-highway.webp", "korea-charter-buses.webp"] },
  { topic: "transport", match: matchesBusTransitTopic, files: ["korea-charter-buses.webp", "seoul-bus.webp", "korea-highway.webp"] },
  { topic: "housing", match: matchesHousingTopic, files: [...HOUSING_PHOTO_FILES] },
  { topic: "exhibition", match: matchesExhibitionExportTopic, files: [...EXHIBITION_PHOTO_FILES, ...EXPORT_PHOTO_FILES] },
  { topic: "business", match: matchesMarketBusinessTopic, files: [...MARKET_PHOTO_FILES] },
  { topic: "festival", match: matchesFestivalTopic, files: [...FESTIVAL_PHOTO_FILES, ...MARKET_PHOTO_FILES] },
  { topic: "childcare", match: (text) => /육아|영유아|아동|출산|보육|가족/.test(text), files: ["school-gate.webp", "korea-garden-path.webp", "rural-trip.webp", "korea-coast-road.webp"] },
  { topic: "senior", match: (text) => /노인|어르신|노년|기초연금|이·미용|이미용/.test(text), files: ["korea-garden-path.webp", "rural-trip.webp", "korea-coast-road.webp", "sarangchae.webp"] },
  { topic: "education", match: (text) => /교육|학생|학자금|장학|대학/.test(text), files: ["national-library.webp", "busan-campus.webp", "school-gate.webp"] },
  { topic: "rural", match: (text) => /농업|농촌|어촌|귀농/.test(text), files: ["rural-trip.webp", "korea-garden-path.webp", "gongsanseong.webp"] },
  { topic: "culture", match: (text) => /문화|궁|한옥|관광/.test(text), files: ["deoksugung.webp", "bukchon.webp", "bulguksa.webp", "palace-museum.webp"] },
  { topic: "youth", match: (text) => /청년|청소년/.test(text), files: ["busan-campus.webp", "korea-garden-path.webp", "korea-coast-road.webp", "seoul-city.webp"] },
  { topic: "ai", match: (text) => /\bAI\b|인공지능|생성형/.test(text), files: ["national-library.webp", "busan-campus.webp", "korea-garden-path.webp", "seoul-city.webp"] },
];

const DEFAULT_FILES = [
  "korea-garden-path.webp",
  "rural-trip.webp",
  "korea-coast-road.webp",
  "korea-coast-road-2.webp",
  "korea-hanmi-factory.webp",
  "seoul-city.webp",
  "bukchon.webp",
];

function resolvePhoto(file: string): string | null {
  if (CARDNEWS_BLOCKED_PHOTO_RE.test(file)) return null;
  for (const root of PHOTO_ROOTS) {
    const path = join(root, file);
    if (existsSync(path)) return path;
  }
  return null;
}

function photoTopic(haystack: string, matchedTopic: string | undefined): string {
  if (matchesHighwayTollTopic(haystack)) return "highway";
  if (matchesBusTransitTopic(haystack)) return "transport";
  if (matchesExhibitionExportTopic(haystack)) return "exhibition";
  if (matchesMarketBusinessTopic(haystack)) return "business";
  if (matchesFestivalTopic(haystack)) return "festival";
  return matchedTopic ?? "policy";
}

export function pickCardnewsPhotos(input: {
  title: string;
  category: string | null;
  slug?: string;
  recentPhotoFiles?: string[];
  count: number;
}): CardnewsPhoto[] {
  const haystack = `${input.category ?? ""} ${input.title}`;
  const highway = matchesHighwayTollTopic(haystack);
  const bus = matchesBusTransitTopic(haystack);
  const housing = matchesHousingTopic(haystack);
  const matched = TOPIC_PHOTOS.find((entry) => entry.match(haystack));
  const preferred = preferredPolicyPhotoFiles(input, matched?.files ?? DEFAULT_FILES);
  const pool = selectRegionSafePhotoFiles(preferred, input, fallbackPolicyPhotoFiles(input));
  const unique: CardnewsPhoto[] = [];
  for (const file of pool) {
    const transport = bus || highway || matchesTransportTopic(haystack);
    if (!highway && /hipass/.test(file)) continue;
    if (!transport && /korea-highway/.test(file)) continue;
    if (!bus && /seoul-bus|korea-charter-buses|jeju-bus/.test(file)) continue;
    if (!housing && /housing-apartments/.test(file)) continue;
    const filePath = resolvePhoto(file);
    if (!filePath) continue;
    if (unique.some((item) => item.filePath === filePath)) continue;
    unique.push({ filePath, topic: photoTopic(haystack, matched?.topic) });
  }
  if (unique.length === 0) {
    throw new Error("Korean policy photos unavailable for card news render");
  }
  const ordered = orderPhotoFilesByRecentUse(
    unique.map((item) => item.filePath),
    input.recentPhotoFiles ?? [],
  );
  return distributePhotoFiles(ordered, input.count).map((filePath) => ({
    filePath,
    topic: unique.find((item) => item.filePath === filePath)?.topic ?? "policy",
  }));
}

export function cardnewsPhotoFileNames(photos: CardnewsPhoto[]): string[] {
  return photos.map((photo) => photoFileName(photo.filePath));
}
