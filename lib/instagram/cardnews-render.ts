// ============================================================
// Card news v2 renderer — 1080×1350 photo-backed PNG
// ============================================================
// Layout matches cardlib_v2: full-bleed photo, header then 7-slot bar,
// gold dash tags, keep-all Hangul wrap, bottom-aligned copy, swipe cue.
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
import {
  fitWrappedText,
  splitHighlight,
  type OverlayFontWeight,
} from "./overlay-text";

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 80;
const MAX_TEXT_WIDTH = 920;
const CHECK_TEXT_WIDTH = 862;
const BOTTOM = 1248;
const OUTRO_BOTTOM = 1180;
const GOLD = "#FFD54F";
const CUE_GOLD = "#FFDB66";
const TEXT_SHADOW = "0 4px 7px rgba(0,0,0,0.78), 0 2px 2px rgba(0,0,0,0.47)";
const KEEP_ALL = { wordBreak: "keep-all" as const, overflowWrap: "normal" as const };

const FONT_PATHS = {
  medium: join(process.cwd(), "assets", "Pretendard-Medium.ttf"),
  semibold: join(process.cwd(), "assets", "Pretendard-SemiBold.ttf"),
  bold: join(process.cwd(), "assets", "Pretendard-Bold.ttf"),
  extrabold: join(process.cwd(), "assets", "Pretendard-ExtraBold.ttf"),
};

const h = createElement;

let fontDataPromise: Promise<{ medium: Buffer; semibold: Buffer; bold: Buffer; extrabold: Buffer }> | null = null;
function loadCardFonts() {
  if (!fontDataPromise) {
    fontDataPromise = Promise.all([
      readFile(FONT_PATHS.medium),
      readFile(FONT_PATHS.semibold),
      readFile(FONT_PATHS.bold),
      readFile(FONT_PATHS.extrabold),
    ]).then(([medium, semibold, bold, extrabold]) => ({ medium, semibold, bold, extrabold }));
  }
  return fontDataPromise;
}

function div(style: CSSProperties, children?: ReactNode): ReactElement {
  return h("div", { style: { display: "flex", ...KEEP_ALL, ...style } }, children);
}

function textLine(
  text: string,
  style: CSSProperties,
  highlight?: string,
  highlightColor = GOLD,
): ReactElement {
  const parts = splitHighlight(text, highlight);
  if (parts.length === 1) {
    return div({ ...style, textShadow: TEXT_SHADOW, whiteSpace: "nowrap" }, text);
  }
  return div({ flexDirection: "row", flexWrap: "nowrap", ...style }, parts.map((part) =>
    div({
      color: part.highlight ? highlightColor : style.color,
      textShadow: TEXT_SHADOW,
      whiteSpace: "pre",
    }, part.text),
  ));
}

function tagLabel(tag: string, accent: string): ReactElement {
  return div({ flexDirection: "row", alignItems: "center" }, [
    div({
      width: 22,
      height: 6,
      borderRadius: 3,
      background: accent,
      marginRight: 12,
    }),
    div({ color: accent, fontSize: 30, fontWeight: 700, textShadow: TEXT_SHADOW }, tag),
  ]);
}

function coverPill(tag: string, accent: string): ReactElement {
  return div({
    alignSelf: "flex-start",
    background: accent,
    color: "#12100C",
    fontSize: 28,
    fontWeight: 700,
    padding: "10px 20px",
    borderRadius: 999,
  }, tag);
}

function fittedLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  maxSize: number,
  minSize: number,
  weight: OverlayFontWeight,
) {
  return fitWrappedText({ text, maxWidth, maxLines, maxSize, minSize, weight });
}

function estimateBlockHeight(card: CardnewsCard): number {
  if (card.layout === "cover") return 26 + 110 + 26 + 44 + 36 + 28;
  if (card.layout === "metric") return 36 + 18 + 128 + 14 + 50 + 20 + 80;
  if (card.layout === "checklist") return 36 + 22 + 80 + 30 + card.items.length * 52;
  if (card.layout === "point") return 36 + 22 + 90 + 24 + 120;
  return 36 + 24 + 80 + 26 + 44 + 34 + 48;
}

function overlayElement(card: CardnewsCard, accent: string, briefingLabel: string, total: number): ReactElement {
  const bodyChildren: ReactNode[] = [];

  if (card.layout === "cover") {
    const headline = fittedLines(card.headline, MAX_TEXT_WIDTH, 2, 92, 70, 800);
    const sub = fittedLines(card.subline, MAX_TEXT_WIDTH, 1, 36, 36, 500);
    bodyChildren.push(
      coverPill(card.tag, accent),
      div({ height: 26 }),
      ...headline.lines.map((line) =>
        textLine(line, {
          color: "#FFFFFF",
          fontSize: headline.fontSize,
          fontWeight: 800,
          lineHeight: 1.2,
        }, card.hl, accent),
      ),
      div({ height: 26 }),
      ...sub.lines.map((line) =>
        textLine(line, { color: "#F0F0F0", fontSize: 36, fontWeight: 500, lineHeight: 1.2 }),
      ),
    );
  } else if (card.layout === "metric") {
    const hero = fittedLines(card.hero ?? card.headline, MAX_TEXT_WIDTH, 1, 128, 92, 800);
    const title = fittedLines(card.title ?? card.headline, MAX_TEXT_WIDTH, 1, 50, 40, 700);
    bodyChildren.push(
      tagLabel(card.tag, accent),
      div({ height: 18 }),
      ...hero.lines.map((line) =>
        textLine(line, { color: accent, fontSize: hero.fontSize, fontWeight: 800, lineHeight: 1.12 }),
      ),
      div({ height: 14 }),
      ...title.lines.map((line) =>
        textLine(line, { color: "#FFFFFF", fontSize: title.fontSize, fontWeight: 700, lineHeight: 1.2 }),
      ),
      div({ height: 20 }),
      ...card.lines.slice(0, 2).flatMap((item) => {
        const fitted = fittedLines(item, MAX_TEXT_WIDTH, 1, 34, 34, 500);
        return fitted.lines.map((line) =>
          textLine(line, { color: "#ECECEC", fontSize: fitted.fontSize, fontWeight: 500, lineHeight: 1.48 }),
        );
      }),
    );
  } else if (card.layout === "checklist") {
    const title = fittedLines(card.title ?? card.headline, MAX_TEXT_WIDTH, 2, 62, 50, 800);
    bodyChildren.push(
      tagLabel(card.tag, accent),
      div({ height: 22 }),
      ...title.lines.map((line) =>
        textLine(line, { color: "#FFFFFF", fontSize: title.fontSize, fontWeight: 800, lineHeight: 1.24 }),
      ),
      div({ height: 30 }),
      ...card.items.slice(0, 4).map((item) => {
        const fitted = fittedLines(item, CHECK_TEXT_WIDTH, 2, 36, 28, 600);
        return div({ flexDirection: "row", alignItems: "flex-start", marginBottom: 10 }, [
          div({ color: accent, fontSize: fitted.fontSize, fontWeight: 700, marginRight: 12, textShadow: TEXT_SHADOW }, "✓"),
          div({ flexDirection: "column", maxWidth: CHECK_TEXT_WIDTH }, fitted.lines.map((line) =>
            textLine(line, { color: "#FFFFFF", fontSize: fitted.fontSize, fontWeight: 600, lineHeight: 1.75 }),
          )),
        ]);
      }),
    );
  } else if (card.layout === "outro") {
    const headline = fittedLines(card.headline, MAX_TEXT_WIDTH, 2, 70, 56, 800);
    bodyChildren.push(
      tagLabel(card.tag, accent),
      div({ height: 24 }),
      ...headline.lines.map((line) =>
        textLine(line, { color: "#FFFFFF", fontSize: headline.fontSize, fontWeight: 800, lineHeight: 1.2 }, card.hl, accent),
      ),
      div({ height: 26 }),
      textLine(card.share ?? card.subline, { color: "#F0F0F0", fontSize: 36, fontWeight: 500, lineHeight: 1.3 }),
      div({ height: 34 }),
      textLine(card.follow ?? "@keepioo_official 팔로우", { color: accent, fontSize: 40, fontWeight: 700, lineHeight: 1.2 }),
    );
  } else {
    const headline = fittedLines(card.headline, MAX_TEXT_WIDTH, 2, 72, 56, 800);
    bodyChildren.push(
      tagLabel(card.tag, accent),
      div({ height: 22 }),
      ...headline.lines.map((line) =>
        textLine(line, { color: "#FFFFFF", fontSize: headline.fontSize, fontWeight: 800, lineHeight: 1.2 }, card.hl, accent),
      ),
      div({ height: 24 }),
      ...card.lines.slice(0, 3).flatMap((item) => {
        const fitted = fittedLines(item, MAX_TEXT_WIDTH, 2, 36, 36, 500);
        return fitted.lines.map((line) =>
          textLine(line, { color: "#ECECEC", fontSize: 36, fontWeight: 500, lineHeight: 1.48 }),
        );
      }),
    );
  }

  if (card.cue) {
    bodyChildren.push(
      div({ height: 18 }),
      div({
        width: "100%",
        justifyContent: "flex-end",
      }, textLine(card.cue, {
        color: card.index === 1 ? GOLD : CUE_GOLD,
        fontSize: 28,
        fontWeight: 700,
      })),
    );
  }

  const slotGap = 8;
  const slotWidth = (MAX_TEXT_WIDTH - slotGap * (total - 1)) / total;
  const slots = Array.from({ length: total }, (_, index) =>
    div({
      width: slotWidth,
      height: 4,
      borderRadius: 2,
      marginRight: index === total - 1 ? 0 : slotGap,
      background: index < card.index ? accent : "rgba(255,255,255,0.28)",
    }),
  );

  const bottom = card.layout === "outro" ? OUTRO_BOTTOM : BOTTOM;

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
        left: MARGIN,
        right: MARGIN,
        top: 52,
        justifyContent: "space-between",
        alignItems: "center",
      }, [
        div({ color: "#FFFFFF", fontSize: 28, fontWeight: 700, textShadow: TEXT_SHADOW }, briefingLabel),
        div({ color: "#FFFFFF", fontSize: 28, fontWeight: 700, textShadow: TEXT_SHADOW }, `${card.index}/${total}`),
      ]),
      div({
        position: "absolute",
        left: MARGIN,
        top: 94,
        flexDirection: "row",
        alignItems: "center",
      }, slots),
      div({
        position: "absolute",
        left: MARGIN,
        width: MAX_TEXT_WIDTH,
        top: 220,
        height: bottom - 220,
        flexDirection: "column",
        justifyContent: "flex-end",
      }, bodyChildren),
    ],
  );
}

function gradientSvg(card: CardnewsCard): Buffer {
  const bottom = card.layout === "outro" ? OUTRO_BOTTOM : BOTTOM;
  const textTop = Math.max(220, bottom - estimateBlockHeight(card));
  const startY = Math.min(HEIGHT * 0.54, Math.max(HEIGHT * 0.4, textTop - 110));
  const startPct = (startY / HEIGHT) * 100;
  const span = 100 - startPct;
  const stop = (ratio: number) => `${(startPct + span * ratio).toFixed(2)}%`;
  return Buffer.from(`
    <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#000" stop-opacity="0.47"/>
          <stop offset="${((230 / HEIGHT) * 100).toFixed(2)}%" stop-color="#000" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="bot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="${startPct.toFixed(2)}%" stop-color="#000" stop-opacity="0"/>
          <stop offset="${stop(0.3)}" stop-color="#000" stop-opacity="0.22"/>
          <stop offset="${stop(0.58)}" stop-color="#000" stop-opacity="0.53"/>
          <stop offset="${stop(0.82)}" stop-color="#000" stop-opacity="0.76"/>
          <stop offset="100%" stop-color="#000" stop-opacity="0.87"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#top)"/>
      <rect width="100%" height="100%" fill="url(#bot)"/>
    </svg>
  `);
}

export async function renderCardnewsPng(
  post: CardnewsPostInput & { recentPhotoFiles?: string[] },
  index: number,
): Promise<Buffer> {
  ensureHarfbuzzWasm();
  const plan = buildCardnewsPlan(post);
  const card = plan.cards[index - 1];
  if (!card) throw new Error("invalid card news index");
  const photos = pickCardnewsPhotos({
    title: post.title,
    category: post.category,
    slug: post.slug,
    recentPhotoFiles: post.recentPhotoFiles,
    count: CARDNEWS_CARD_COUNT,
  });
  const photoPath = photos[index - 1]?.filePath;
  if (!photoPath) throw new Error("card news photo missing");

  const overlayText = [
    card.headline,
    card.subline,
    card.hero,
    card.title,
    card.share,
    card.follow,
    card.cue,
    ...card.lines,
    ...card.items,
    plan.briefingLabel,
  ].filter(Boolean).join("\n");
  assertNoPhotoCredit(overlayText, "cardnews-overlay");

  const fonts = await loadCardFonts();
  const photo = await sharp(photoPath)
    .rotate()
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "centre" })
    .modulate(
      card.layout === "outro"
        ? { brightness: 0.62, saturation: 0.75 }
        : { brightness: 0.92, saturation: 0.96 },
    )
    .toBuffer();
  const svg = await satori(overlayElement(card, plan.accent, plan.briefingLabel, CARDNEWS_CARD_COUNT), {
    width: WIDTH,
    height: HEIGHT,
    fonts: [
      { name: "Pretendard", data: fonts.medium, style: "normal", weight: 500 },
      { name: "Pretendard", data: fonts.semibold, style: "normal", weight: 600 },
      { name: "Pretendard", data: fonts.bold, style: "normal", weight: 700 },
      { name: "Pretendard", data: fonts.extrabold, style: "normal", weight: 800 },
    ],
  });
  return sharp(photo)
    .composite([
      { input: await sharp(gradientSvg(card)).png().toBuffer() },
      { input: Buffer.from(svg) },
    ])
    .png()
    .toBuffer();
}
