// ============================================================
// Policy Reels v2 photo picker — Korean / policy-relevant stills only
// ============================================================
// Uses first-party news photos already stored in /public. Photo credits
// stay out of frames and captions. Overseas stock in the news library
// (tour guide, vaccination, calculator, dog) is excluded.
// ============================================================

import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  matchesBusTransitTopic,
  matchesHighwayTollTopic,
  matchesHousingTopic,
} from "../topic-match";
import { selectRegionSafePhotoFiles } from "./policy-photo-pool";

export type ReelPhoto = {
  filePath: string;
  topic: string;
};

const PHOTO_ROOTS = [
  join(process.cwd(), "public", "images", "news"),
  join("/var/task", "public", "images", "news"),
];

const BLOCKED_PHOTO_RE =
  /tour-guide|vaccination|calculator|dog\.webp|pregnancy|child-blocks|hanbok|jeongeup-market|dongnae|mobile-chat|solar-panels|education-books|hangul/i;

const TOPIC_PHOTOS: Array<{ topic: string; match: (text: string) => boolean; files: string[] }> = [
  { topic: "highway", match: matchesHighwayTollTopic, files: ["hipass.webp", "seoul-city.webp"] },
  { topic: "transport", match: matchesBusTransitTopic, files: ["seoul-bus.webp", "seoul-city.webp"] },
  { topic: "housing", match: matchesHousingTopic, files: ["housing-apartments.webp", "bukchon.webp", "seoul-city.webp"] },
  { topic: "childcare", match: (text) => /육아|영유아|아동|출산|보육|가족/.test(text), files: ["school-gate.webp", "housing-apartments.webp", "bukchon.webp"] },
  { topic: "senior", match: (text) => /노인|어르신|노년|기초연금|이·미용|이미용/.test(text), files: ["bukchon.webp", "housing-apartments.webp", "sarangchae.webp"] },
  { topic: "education", match: (text) => /교육|학생|학자금|장학|대학/.test(text), files: ["national-library.webp", "busan-campus.webp", "school-gate.webp"] },
  { topic: "business", match: (text) => /소상공|자영|사업자|창업|시장|정책자금|임차료|점포/.test(text), files: ["housing-apartments.webp", "bukchon.webp", "seoul-city.webp"] },
  { topic: "rural", match: (text) => /농업|농촌|어촌|귀농/.test(text), files: ["rural-trip.webp", "gongsanseong.webp"] },
  { topic: "culture", match: (text) => /문화|궁|한옥|관광/.test(text), files: ["deoksugung.webp", "bukchon.webp", "bulguksa.webp"] },
  { topic: "youth", match: (text) => /청년|청소년/.test(text), files: ["busan-campus.webp", "seoul-city.webp", "housing-apartments.webp"] },
];

const DEFAULT_FILES = ["seoul-city.webp", "sarangchae.webp", "deoksugung.webp", "bukchon.webp", "housing-apartments.webp"];

function resolvePhoto(file: string): string | null {
  if (BLOCKED_PHOTO_RE.test(file)) return null;
  for (const root of PHOTO_ROOTS) {
    const path = join(root, file);
    if (existsSync(path)) return path;
  }
  return null;
}

export function pickReelPhotos(input: { title: string; category: string | null; count: number }): ReelPhoto[] {
  const haystack = `${input.category ?? ""} ${input.title}`;
  const highway = matchesHighwayTollTopic(haystack);
  const bus = matchesBusTransitTopic(haystack);
  const matched = TOPIC_PHOTOS.find((entry) => entry.match(haystack));
  const files = selectRegionSafePhotoFiles(
    [...(matched?.files ?? []), ...(highway ? ["hipass.webp"] : []), ...(bus ? ["seoul-bus.webp"] : []), ...DEFAULT_FILES],
    input,
  );
  const unique: ReelPhoto[] = [];
  for (const file of files) {
    if (!highway && /hipass/.test(file)) continue;
    if (!bus && /seoul-bus/.test(file)) continue;
    const filePath = resolvePhoto(file);
    if (!filePath) continue;
    if (unique.some((item) => item.filePath === filePath)) continue;
    unique.push({ filePath, topic: matched?.topic ?? "policy" });
    if (unique.length >= Math.max(1, input.count)) break;
  }
  if (unique.length === 0) {
    throw new Error("Korean policy photos unavailable for Reels render");
  }
  while (unique.length < input.count) unique.push(unique[unique.length % unique.length]);
  return unique;
}
