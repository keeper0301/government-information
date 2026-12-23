// ============================================================
// Instagram Reels MP4 renderer — Policy Reels v2
// ============================================================
// Full-bleed Korean photo frames, cinematic lower gradient, gold hero
// figures, Edge TTS narration, ducked original BGM. Result is uploaded
// to Supabase public storage for the publish cron.
// Layout matches render_policy_reel: 1080×1920, 30fps, TEXT_BOTTOM 1500.
// ============================================================

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { createElement, type CSSProperties, type ReactElement, type ReactNode } from "react";
import satori from "satori";
import sharp from "sharp";
import ffmpegPath from "ffmpeg-static";
import { buildReelVideoPlan, type ReelVideoPostInput, type ReelVideoSlide } from "./reel-video-plan";
import { resolveInstagramCardHook } from "./card-hook";
import { ensureHarfbuzzWasm } from "./reel-harfbuzz";
import { pickReelPhotos } from "./reel-photos";
import { writeNarrationMp3 } from "./reel-tts";
import { fitWrappedText, splitHighlight, type OverlayFontWeight } from "./overlay-text";

export type RenderReelVideoResult = {
  filePath: string;
  durationSeconds: number;
  cleanup: () => Promise<void>;
};

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const SAFE_TOP = 250;
const SAFE_BOTTOM = 420;
const SAFE_LEFT = 80;
const SAFE_RIGHT = 150;
const TEXT_RIGHT = WIDTH - SAFE_RIGHT;
const TEXT_BOTTOM = HEIGHT - SAFE_BOTTOM;
const MAXW = 850;
const GOLD = "#FFD54F";
const KEEP_ALL = { wordBreak: "keep-all" as const, overflowWrap: "normal" as const };
const HEADER_SHADOW = "0 4px 4px rgba(0,0,0,0.59)";
const KEN_BURNS = ["zoom_in", "pan_right", "zoom_out", "pan_left"] as const;

const FONT_PATHS = {
  medium: join(process.cwd(), "assets", "Pretendard-Medium.ttf"),
  semibold: join(process.cwd(), "assets", "Pretendard-SemiBold.ttf"),
  bold: join(process.cwd(), "assets", "Pretendard-Bold.ttf"),
  extrabold: join(process.cwd(), "assets", "Pretendard-ExtraBold.ttf"),
  black: join(process.cwd(), "assets", "Pretendard-Black.ttf"),
};

const h = createElement;

let fontDataPromise: Promise<{
  medium: Buffer;
  semibold: Buffer;
  bold: Buffer;
  extrabold: Buffer;
  black: Buffer;
}> | null = null;
function loadFrameFonts() {
  if (!fontDataPromise) {
    fontDataPromise = Promise.all([
      readFile(FONT_PATHS.medium),
      readFile(FONT_PATHS.semibold),
      readFile(FONT_PATHS.bold),
      readFile(FONT_PATHS.extrabold),
      readFile(FONT_PATHS.black),
    ]).then(([medium, semibold, bold, extrabold, black]) => ({
      medium, semibold, bold, extrabold, black,
    }));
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
): ReactElement {
  const parts = splitHighlight(text, highlight);
  if (parts.length === 1) return div({ ...style, whiteSpace: "nowrap" }, text);
  return div({ flexDirection: "row", flexWrap: "nowrap", ...style }, parts.map((part) =>
    div({ color: part.highlight ? GOLD : style.color, whiteSpace: "pre" }, part.text),
  ));
}

function fitted(
  text: string,
  maxLines: number,
  maxSize: number,
  minSize: number,
  weight: OverlayFontWeight,
) {
  return fitWrappedText({
    text,
    maxWidth: MAXW,
    maxLines,
    maxSize,
    minSize,
    weight,
  });
}

function overlayElement(
  slide: ReelVideoSlide,
  index: number,
  total: number,
  hookLabel: string,
): ReactElement {
  const kind = slide.kind ?? (index === 0 ? "hook" : index === total - 1 ? "outro" : "list");
  const counter = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  const label = slide.label ?? slide.eyebrow;
  const bodyChildren: ReactNode[] = [];

  bodyChildren.push(
    div({ color: GOLD, fontSize: 38, fontWeight: 700, marginBottom: 26 }, label),
  );

  if (kind === "hook" || kind === "outro") {
    const headlineText = (slide.headline ?? slide.title).replace(/\n/g, " ");
    const headline = fitted(headlineText, 2, kind === "hook" ? 104 : 92, 68, 800);
    const subText = slide.sub ?? (kind === "hook" ? hookLabel : "@keepioo_official 팔로우");
    const sub = fitted(subText, 2, 48, 36, 500);
    const headlineLines = kind === "outro" && slide.headline?.includes("\n")
      ? slide.headline.split("\n").flatMap((line) => fitted(line, 1, 92, 68, 800).lines)
      : headline.lines;
    bodyChildren.push(
      ...headlineLines.map((line) =>
        textLine(line, {
          color: "#FFFFFF",
          fontSize: headline.fontSize,
          fontWeight: 800,
          lineHeight: 1.2,
        }, slide.hl),
      ),
      div({ height: 22 }),
      ...sub.lines.map((line) =>
        textLine(line, {
          color: "#F0F0F0",
          fontSize: sub.fontSize,
          fontWeight: 500,
          lineHeight: 1.42,
        }, slide.subHl),
      ),
    );
  } else if (kind === "beat" && slide.hero) {
    const hero = fitted(slide.hero, 1, 150, 90, 900);
    const headline = fitted(slide.headline ?? slide.title, 2, 76, 54, 800);
    const sub = fitted(slide.sub ?? slide.items?.[0] ?? "", 2, 48, 36, 500);
    bodyChildren.push(
      ...hero.lines.map((line) =>
        textLine(line, { color: GOLD, fontSize: hero.fontSize, fontWeight: 900, lineHeight: 1.12 }),
      ),
      ...headline.lines.map((line) =>
        textLine(line, { color: "#FFFFFF", fontSize: headline.fontSize, fontWeight: 800, lineHeight: 1.2 }),
      ),
      div({ height: 18 }),
      ...sub.lines.map((line) =>
        textLine(line, { color: "#EEEEEE", fontSize: sub.fontSize, fontWeight: 500, lineHeight: 1.42 }),
      ),
    );
  } else {
    const headline = fitted(slide.headline ?? slide.title, 2, 92, 64, 800);
    const items = (slide.items ?? []).slice(0, 3);
    bodyChildren.push(
      ...headline.lines.map((line) =>
        textLine(line, { color: "#FFFFFF", fontSize: headline.fontSize, fontWeight: 800, lineHeight: 1.2 }),
      ),
      div({ height: 24 }),
      ...items.flatMap((item) => {
        const lines = fitWrappedText({
          text: item,
          maxWidth: MAXW - 36,
          maxLines: 3,
          maxSize: 52,
          minSize: 38,
          weight: 600,
        });
        return [
          div({ flexDirection: "row", alignItems: "flex-start", marginBottom: 8 }, [
            div({ color: GOLD, fontSize: lines.fontSize, fontWeight: 600, whiteSpace: "pre" }, "·  "),
            div({ flexDirection: "column", maxWidth: MAXW - 36 }, lines.lines.map((line) =>
              textLine(line, {
                color: "#F2F2F2",
                fontSize: lines.fontSize,
                fontWeight: 600,
                lineHeight: 1.5,
              }),
            )),
          ]),
        ];
      }),
    );
  }

  return div(
    {
      display: "flex",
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
        top: 254,
        width: TEXT_RIGHT - SAFE_LEFT,
        height: 4,
        background: "rgba(255,255,255,0.31)",
        borderRadius: 2,
      }),
      div({
        position: "absolute",
        left: SAFE_LEFT,
        width: TEXT_RIGHT - SAFE_LEFT,
        top: 266,
        justifyContent: "space-between",
        alignItems: "center",
      }, [
        div({ color: "#FFFFFF", fontSize: 32, fontWeight: 600, textShadow: HEADER_SHADOW }, "keepioo 정책 브리핑"),
        div({ color: "#FFFFFF", fontSize: 32, fontWeight: 600, textShadow: HEADER_SHADOW }, counter),
      ]),
      div({
        position: "absolute",
        left: SAFE_LEFT,
        width: MAXW,
        top: SAFE_TOP + 90,
        height: TEXT_BOTTOM - (SAFE_TOP + 90),
        flexDirection: "column",
        justifyContent: "flex-end",
      }, bodyChildren),
    ],
  );
}

function gradientSvg(): Buffer {
  const stop = (y: number) => `${((y / HEIGHT) * 100).toFixed(2)}%`;
  return Buffer.from(`
    <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#000" stop-opacity="0.55"/>
          <stop offset="${stop(460)}" stop-color="#000" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="bot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="${stop(560)}" stop-color="#000" stop-opacity="0"/>
          <stop offset="${stop(820)}" stop-color="#000" stop-opacity="0.27"/>
          <stop offset="${stop(1040)}" stop-color="#000" stop-opacity="0.59"/>
          <stop offset="${stop(1240)}" stop-color="#000" stop-opacity="0.80"/>
          <stop offset="${stop(1500)}" stop-color="#000" stop-opacity="0.91"/>
          <stop offset="100%" stop-color="#000" stop-opacity="0.96"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#top)"/>
      <rect width="100%" height="100%" fill="url(#bot)"/>
    </svg>
  `);
}

async function renderSlideOverlay(
  slide: ReelVideoSlide,
  index: number,
  total: number,
  dir: string,
  hookLabel: string,
): Promise<string> {
  ensureHarfbuzzWasm();
  const path = join(dir, `overlay-${String(index + 1).padStart(2, "0")}.png`);
  const fonts = await loadFrameFonts();
  const svg = await satori(overlayElement(slide, index, total, hookLabel), {
    width: WIDTH,
    height: HEIGHT,
    fonts: [
      { name: "Pretendard", data: fonts.medium, style: "normal", weight: 500 },
      { name: "Pretendard", data: fonts.semibold, style: "normal", weight: 600 },
      { name: "Pretendard", data: fonts.bold, style: "normal", weight: 700 },
      { name: "Pretendard", data: fonts.extrabold, style: "normal", weight: 800 },
      { name: "Pretendard", data: fonts.black, style: "normal", weight: 900 },
    ],
  });
  await sharp({
    create: {
      width: WIDTH,
      height: HEIGHT,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: await sharp(gradientSvg()).png().toBuffer() },
      { input: Buffer.from(svg) },
    ])
    .png()
    .toFile(path);
  return path;
}

function kenBurnsFilter(index: number, frames: number): string {
  const motion = KEN_BURNS[index % KEN_BURNS.length];
  const last = Math.max(1, frames - 1);
  if (motion === "zoom_in") {
    return `zoompan=z='min(1.0+0.0012*on,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${WIDTH}x${HEIGHT}:fps=${FPS}`;
  }
  if (motion === "zoom_out") {
    return `zoompan=z='if(eq(on,1),1.12,max(1.12-0.0012*on,1.0))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${WIDTH}x${HEIGHT}:fps=${FPS}`;
  }
  if (motion === "pan_right") {
    return `zoompan=z='1.12':x='(iw-iw/zoom)*on/${last}':y='ih/2-(ih/zoom/2)':d=${frames}:s=${WIDTH}x${HEIGHT}:fps=${FPS}`;
  }
  return `zoompan=z='1.12':x='(iw-iw/zoom)*(1-on/${last})':y='ih/2-(ih/zoom/2)':d=${frames}:s=${WIDTH}x${HEIGHT}:fps=${FPS}`;
}

function resolveFfmpegPath(): string | null {
  const candidates = [
    ffmpegPath,
    join(process.cwd(), "node_modules", "ffmpeg-static", "ffmpeg"),
    "/var/task/node_modules/ffmpeg-static/ffmpeg",
  ].filter(Boolean) as string[];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function runFfmpeg(args: string[]): Promise<void> {
  const binary = resolveFfmpegPath();
  if (!binary) return Promise.reject(new Error("ffmpeg-static binary unavailable"));
  return new Promise((resolve, reject) => {
    const child = spawn(binary as string, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code: number | null) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg failed (${code}): ${stderr.slice(-1000)}`));
    });
  });
}

function buildNarration(slides: ReelVideoSlide[]): string {
  return slides
    .map((slide) => slide.voice || `${slide.title}. ${slide.body}`)
    .join(". ")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 280);
}

export async function renderReelVideo(post: ReelVideoPostInput): Promise<RenderReelVideoResult> {
  const plan = buildReelVideoPlan(post);
  const hookLabel = resolveInstagramCardHook({
    title: post.title,
    description: post.meta_description,
    category: post.category ?? "정책정보",
  }).label;
  const photos = pickReelPhotos({
    title: post.title,
    category: post.category,
    count: plan.slides.length,
  });
  const dir = await mkdtemp(join(tmpdir(), "keepioo-reel-"));
  const narrationPath = join(dir, "narration.mp3");
  const bgmPath = join(dir, "bgm.wav");
  const outputPath = join(dir, "reel.mp4");
  try {
    const overlays: string[] = [];
    const photoPaths: string[] = [];
    for (let i = 0; i < plan.slides.length; i += 1) {
      const photoPath = join(dir, `photo-${String(i + 1).padStart(2, "0")}.png`);
      await sharp(photos[i].filePath)
        .rotate()
        .resize(WIDTH, HEIGHT, { fit: "cover", position: "centre" })
        .modulate({ brightness: 0.92, saturation: 0.96 })
        .png()
        .toFile(photoPath);
      photoPaths.push(photoPath);
      overlays.push(await renderSlideOverlay(plan.slides[i], i, plan.slides.length, dir, hookLabel));
    }
    await writeNarrationMp3(buildNarration(plan.slides), narrationPath);
    const durationSeconds = Math.min(19, Math.max(15, plan.durationSeconds));
    const sceneDurations = plan.slides.map((slide) => slide.durationSeconds ?? 2.5);
    const sceneSum = sceneDurations.reduce((sum, value) => sum + value, 0);
    const scaled = sceneDurations.map((value) => (value / sceneSum) * durationSeconds);

    await runFfmpeg([
      "-y",
      "-f", "lavfi",
      "-i", `sine=frequency=196:sample_rate=44100:duration=${durationSeconds.toFixed(2)}`,
      "-f", "lavfi",
      "-i", `sine=frequency=247:sample_rate=44100:duration=${durationSeconds.toFixed(2)}`,
      "-f", "lavfi",
      "-i", `sine=frequency=294:sample_rate=44100:duration=${durationSeconds.toFixed(2)}`,
      "-filter_complex",
      "[0:a][1:a][2:a]amix=inputs=3:normalize=0,volume=0.045,afade=t=in:d=0.4,afade=t=out:st=" +
        `${Math.max(0, durationSeconds - 1).toFixed(2)}:d=1,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo`,
      bgmPath,
    ]);

    const inputs: string[] = [];
    const filters: string[] = [];
    let elapsed = 0;
    photoPaths.forEach((photo, index) => {
      const frames = Math.max(1, Math.round(scaled[index] * FPS));
      inputs.push("-loop", "1", "-i", photo);
      inputs.push("-loop", "1", "-i", overlays[index]);
      const photoIndex = index * 2;
      const overlayIndex = photoIndex + 1;
      const dip = plan.slides[index]?.kind === "outro"
        ? `,fade=t=in:d=0.28,fade=t=out:st=${Math.max(0, scaled[index] - 0.28).toFixed(2)}:d=0.28`
        : "";
      const fillWidth = `${TEXT_RIGHT - SAFE_LEFT}*min(1\\,(${elapsed.toFixed(3)}+T)/${durationSeconds.toFixed(3)})`;
      elapsed += scaled[index];
      filters.push(
        `[${photoIndex}:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},${kenBurnsFilter(index, frames)},trim=duration=${scaled[index].toFixed(3)},setpts=PTS-STARTPTS[bg${index}]`,
        `[${overlayIndex}:v]format=rgba,trim=duration=${scaled[index].toFixed(3)},setpts=PTS-STARTPTS[ov${index}]`,
        `color=c=0xFFD54F:s=${TEXT_RIGHT - SAFE_LEFT}x4:d=${scaled[index].toFixed(3)}:r=${FPS},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,${fillWidth}),255,0)'[bar${index}]`,
        `[bg${index}][ov${index}]overlay=0:0:format=auto[base${index}]`,
        `[base${index}][bar${index}]overlay=${SAFE_LEFT}:254:format=auto${dip},fps=${FPS},format=yuv420p,setsar=1[v${index}]`,
      );
    });
    const concat = photoPaths.map((_, index) => `[v${index}]`).join("");
    filters.push(`${concat}concat=n=${photoPaths.length}:v=1:a=0[v]`);
    const voiceIndex = photoPaths.length * 2;
    const bgmIndex = voiceIndex + 1;
    filters.push(
      `[${voiceIndex}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=1.08,atrim=0:${durationSeconds.toFixed(2)},afade=t=out:st=${Math.max(0, durationSeconds - 0.45).toFixed(2)}:d=0.45,apad,asplit=2[voice][voiceSC]`,
      `[${bgmIndex}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=0.9[bgm]`,
      `[bgm][voiceSC]sidechaincompress=threshold=0.04:ratio=6:attack=20:release=280[ducked]`,
      `[voice][ducked]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89[a]`,
    );

    await runFfmpeg([
      "-y",
      ...inputs,
      "-i", narrationPath,
      "-i", bgmPath,
      "-filter_complex", filters.join(";"),
      "-map", "[v]",
      "-map", "[a]",
      "-t", String(durationSeconds),
      "-c:v", "libx264",
      "-c:a", "aac",
      "-b:a", "192k",
      "-threads", "1",
      "-preset", "ultrafast",
      "-movflags", "+faststart",
      "-r", String(FPS),
      "-pix_fmt", "yuv420p",
      outputPath,
    ]);
    return {
      filePath: outputPath,
      durationSeconds,
      cleanup: () => rm(dir, { recursive: true, force: true }),
    };
  } catch (err) {
    await rm(dir, { recursive: true, force: true });
    throw err;
  }
}
