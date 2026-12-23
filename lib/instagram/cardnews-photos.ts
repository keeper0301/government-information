// ============================================================
// Card news v2 photo picker — Korean place photos, no credits
// ============================================================
// Prefer first-party Korean street/market/transit/office/daily stills.
// Exclude overseas stock, identifiable faces, and shop signs with phone
// numbers. Photo credits never leave this module.
// Transport stills stay on transport topics only.
// jeongeup-market / dongnae stay blocked: readable phone numbers and faces.
// ============================================================

import { existsSync } from "node:fs";
import { join } from "node:path";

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

const TRANSPORT_RE = /교통|버스|하이패스|지하철|대중교통|도로|통행료|고속도로|요금소/;

const TOPIC_PHOTOS: Array<{ topic: string; match: RegExp; files: string[] }> = [
  { topic: "transport", match: TRANSPORT_RE, files: ["hipass.webp", "seoul-bus.webp", "seoul-city.webp"] },
  { topic: "housing", match: /주거|월세|전세|임대|아파트|주택|보증금/, files: ["housing-apartments.webp", "bukchon.webp", "seoul-city.webp"] },
  { topic: "childcare", match: /육아|영유아|아동|출산|보육|가족/, files: ["school-gate.webp", "housing-apartments.webp", "bukchon.webp"] },
  { topic: "senior", match: /노인|어르신|노년|기초연금|이·미용|이미용/, files: ["bukchon.webp", "housing-apartments.webp", "sarangchae.webp"] },
  { topic: "education", match: /교육|학생|학자금|장학|대학/, files: ["national-library.webp", "busan-campus.webp", "school-gate.webp"] },
  { topic: "business", match: /소상공|자영|사업자|창업|시장|정책자금|임차료|점포/, files: ["housing-apartments.webp", "bukchon.webp", "seoul-city.webp"] },
  { topic: "rural", match: /농업|농촌|어촌|귀농/, files: ["rural-trip.webp", "gongsanseong.webp"] },
  { topic: "culture", match: /문화|궁|한옥|관광/, files: ["deoksugung.webp", "bukchon.webp", "bulguksa.webp", "palace-museum.webp"] },
  { topic: "youth", match: /청년|청소년/, files: ["busan-campus.webp", "seoul-city.webp", "housing-apartments.webp"] },
  { topic: "ai", match: /\bAI\b|인공지능|생성형/, files: ["national-library.webp", "busan-campus.webp", "seoul-city.webp"] },
];

const DEFAULT_FILES = [
  "seoul-city.webp",
  "bukchon.webp",
  "housing-apartments.webp",
  "sarangchae.webp",
];

function resolvePhoto(file: string): string | null {
  if (CARDNEWS_BLOCKED_PHOTO_RE.test(file)) return null;
  for (const root of PHOTO_ROOTS) {
    const path = join(root, file);
    if (existsSync(path)) return path;
  }
  return null;
}

export function pickCardnewsPhotos(input: { title: string; category: string | null; count: number }): CardnewsPhoto[] {
  const haystack = `${input.category ?? ""} ${input.title}`;
  const transport = TRANSPORT_RE.test(haystack);
  const matched = TOPIC_PHOTOS.find((entry) => entry.match.test(haystack));
  const pool = matched?.files ?? (transport ? ["hipass.webp", "seoul-bus.webp", ...DEFAULT_FILES] : DEFAULT_FILES);
  const unique: CardnewsPhoto[] = [];
  for (const file of pool) {
    if (!transport && /hipass|seoul-bus/.test(file)) continue;
    const filePath = resolvePhoto(file);
    if (!filePath) continue;
    if (unique.some((item) => item.filePath === filePath)) continue;
    unique.push({ filePath, topic: matched?.topic ?? "policy" });
  }
  if (unique.length === 0) {
    throw new Error("Korean policy photos unavailable for card news render");
  }
  const photos: CardnewsPhoto[] = [];
  while (photos.length < Math.max(1, input.count)) {
    photos.push(unique[photos.length % unique.length]);
  }
  return photos;
}
