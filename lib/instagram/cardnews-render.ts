// ============================================================
// Card news v2 renderer — 1080×1350 photo-backed PNG
// ============================================================
// Full-bleed Korean photo, 7-slot progress bar, multi-stop lower
// gradient, Pretendard type. Uses the same satori/harfbuzz wasm
// pattern as Policy Reels v2 so Vercel serverless can shape Hangul.
// ============================================================

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createElement, type CSSProperties, type ReactElement, type ReactNode } from "react";
import satori from "satori";
import sharp from "sharp";
import { ensureHarfbuzzWasm } from "./reel-harfbuzz";
import { pickCardnewsPhotos } from "./cardnews-photos";
import { buildCardnewsPlan, type CardnewsCard, type CardnewsPostInput } from "./cardnews-plan";
import { CARDNEWS_CARD_COUNT } from "./cardnews-version";
import { assertNoPhotoCredit } from "./cardnews-prompt";

const WIDTH = 1080;
const HEIGHT = 1350;
const SAFE_LEFT = 72;
const SAFE_RIGHT = 72;
const TEXT_WIDTH = WIDTH - SAFE_LEFT - SAFE_RIGHT;
const PRETENDARD_BOLD_TTF = join(process.cwd(), "assets", "Pretendard-Bold.ttf");
const PRETENDARD_MEDIUM_TTF = join(process.cwd(), "assets", "Pretendard-Medium.ttf");

const h = createElement;

let fontDataPromise: Promise<{ bold: Buffer; medium: Buffer }> | null = null;
function loadCardFonts(): Promise<{ bold: Buffer; medium: Buffer }> {
  if (!fontDataPromise) {
    fontDataPromise = Promise.all([
      readFile(PRETENDARD_BOLD_TTF),
      readFile(PRETENDARD_MEDIUM_TTF),
    ]).then(([bold, medium]) => ({ bold, medium }));
  }
  return fontDataPromise;
}

function div(style: CSSProperties, children?: ReactNode): ReactElement {
  return h("div", { style: { display: "flex", ...style } }, children);
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word;
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === 0 && text.trim()) lines.push(text.trim().slice(0, maxChars));
  return lines.slice(0, maxLines);
}

function overlayElement(card: CardnewsCard, accent: string, briefingLabel: string): ReactElement {
  const headline = wrapLines(card.headline, card.layout === "cover" ? 12 : 14, 3);
  const bodyChildren: ReactNode[] = [];

  if (card.layout === "cover") {
    bodyChildren.push(
      div({
        alignSelf: "flex-start",
        background: accent,
        color: "#1A1A1A",
        fontSize: 28,
        fontWeight: 700,
        padding: "10px 22px",
        borderRadius: 999,
        marginBottom: 28,
      }, briefingLabel),
      ...headline.map((line) =>
        div({ color: "#ffffff", fontSize: 68, fontWeight: 700, lineHeight: 1.16, letterSpacing: "-0.03em" }, line),
      ),
      div({ color: "#f3f3f3", fontSize: 34, fontWeight: 500, marginTop: 22, lineHeight: 1.35 }, card.subline),
    );
  } else if (card.layout === "metric") {
    bodyChildren.push(
      div({ color: accent, fontSize: 30, fontWeight: 700, marginBottom: 12 }, card.eyebrow),
      div({ color: accent, fontSize: 92, fontWeight: 700, lineHeight: 1.02, letterSpacing: "-0.04em" }, card.hero ?? card.headline),
      ...wrapLines(card.subline, 18, 2).map((line) =>
        div({ color: "#ffffff", fontSize: 36, fontWeight: 700, marginTop: 14, lineHeight: 1.28 }, line),
      ),
    );
  } else if (card.layout === "outro") {
    bodyChildren.push(
      div({ color: accent, fontSize: 30, fontWeight: 700, marginBottom: 16 }, briefingLabel),
      ...headline.map((line) =>
        div({ color: "#ffffff", fontSize: 58, fontWeight: 700, lineHeight: 1.18 }, line),
      ),
      div({ color: "#eeeeee", fontSize: 32, fontWeight: 500, marginTop: 18 }, card.subline),
      ...card.items.map((item) =>
        div({ color: accent, fontSize: 34, fontWeight: 700, marginTop: 14 }, item),
      ),
    );
  } else {
    bodyChildren.push(
      div({ color: accent, fontSize: 30, fontWeight: 700, marginBottom: 12 }, card.eyebrow),
      ...headline.map((line) =>
        div({ color: "#ffffff", fontSize: 52, fontWeight: 700, lineHeight: 1.18 }, line),
      ),
      div({ color: "#f0f0f0", fontSize: 30, fontWeight: 500, marginTop: 14, marginBottom: 8, lineHeight: 1.35 }, card.subline),
      ...card.items.slice(0, 4).flatMap((item) =>
        wrapLines(item, 18, 2).map((line, lineIndex) =>
          div({ flexDirection: "row", alignItems: "flex-start", marginTop: lineIndex === 0 ? 14 : 4 }, [
            div({ color: accent, fontSize: 34, fontWeight: 700, marginRight: 12 }, lineIndex === 0 ? (card.layout === "checklist" ? "✓" : "·") : " "),
            div({ color: "#f4f4f4", fontSize: 34, fontWeight: 700, lineHeight: 1.28, maxWidth: TEXT_WIDTH - 48 }, line),
          ]),
        ),
      ),
    );
  }

  const slots = Array.from({ length: CARDNEWS_CARD_COUNT }, (_, index) =>
    div({
      flex: 1,
      height: 8,
      borderRadius: 4,
      marginRight: index === CARDNEWS_CARD_COUNT - 1 ? 0 : 8,
      background: index < card.index ? accent : "rgba(255,255,255,0.32)",
    }),
  );

  return div(
    {
      flexDirection: "column",
      width: WIDTH,
      height: HEIGHT,
      position: "relative",
      fontFamily: "Pretendard",
    },
    [
      div({
        position: "absolute",
        left: SAFE_LEFT,
        right: SAFE_RIGHT,
        top: 48,
        flexDirection: "row",
        alignItems: "center",
      }, slots),
      div({
        position: "absolute",
        left: SAFE_LEFT,
        right: SAFE_RIGHT,
        top: 78,
        justifyContent: "space-between",
        alignItems: "center",
      }, [
        div({ color: "#ffffff", fontSize: 26, fontWeight: 700 }, briefingLabel),
        div({ color: "#ffffff", fontSize: 26, fontWeight: 700 }, `${String(card.index).padStart(2, "0")} / 07`),
      ]),
      div({
        position: "absolute",
        left: SAFE_LEFT,
        right: SAFE_RIGHT,
        top: 220,
        bottom: 88,
        flexDirection: "column",
        justifyContent: "flex-end",
        paddingBottom: 8,
      }, bodyChildren),
    ],
  );
}

function gradientSvg(): Buffer {
  return Buffer.from(`
    <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#000" stop-opacity="0.50"/>
          <stop offset="22%" stop-color="#000" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="bot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="24%" stop-color="#000" stop-opacity="0"/>
          <stop offset="46%" stop-color="#000" stop-opacity="0.30"/>
          <stop offset="64%" stop-color="#000" stop-opacity="0.62"/>
          <stop offset="82%" stop-color="#000" stop-opacity="0.84"/>
          <stop offset="100%" stop-color="#000" stop-opacity="0.94"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#top)"/>
      <rect width="100%" height="100%" fill="url(#bot)"/>
    </svg>
  `);
}

export async function renderCardnewsPng(post: CardnewsPostInput, index: number): Promise<Buffer> {
  ensureHarfbuzzWasm();
  const plan = buildCardnewsPlan(post);
  const card = plan.cards[index - 1];
  if (!card) throw new Error("invalid card news index");
  const photos = pickCardnewsPhotos({
    title: post.title,
    category: post.category,
    count: CARDNEWS_CARD_COUNT,
  });
  const photoPath = photos[index - 1]?.filePath;
  if (!photoPath) throw new Error("card news photo missing");

  const overlayText = [card.headline, card.subline, card.hero, ...card.items, plan.briefingLabel].filter(Boolean).join("\n");
  assertNoPhotoCredit(overlayText, "cardnews-overlay");

  const { bold, medium } = await loadCardFonts();
  const photo = await sharp(photoPath)
    .rotate()
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "centre" })
    .modulate({ brightness: 0.92, saturation: 0.96 })
    .toBuffer();
  const svg = await satori(overlayElement(card, plan.accent, plan.briefingLabel), {
    width: WIDTH,
    height: HEIGHT,
    fonts: [
      { name: "Pretendard", data: bold, style: "normal", weight: 700 },
      { name: "Pretendard", data: medium, style: "normal", weight: 500 },
    ],
  });
  return sharp(photo)
    .composite([
      { input: await sharp(gradientSvg()).png().toBuffer() },
      { input: Buffer.from(svg) },
    ])
    .png()
    .toBuffer();
}
