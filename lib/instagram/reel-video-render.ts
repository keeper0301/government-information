// ============================================================
// Instagram Reels MP4 renderer — Policy Reels v2
// ============================================================
// Full-bleed Korean photo frames, cinematic lower gradient, gold hero
// figures, Edge TTS narration, ducked original BGM. Result is uploaded
// to Supabase public storage for the publish cron.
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

export type RenderReelVideoResult = {
  filePath: string;
  durationSeconds: number;
  cleanup: () => Promise<void>;
};

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 24;
const SAFE_TOP = 250;
const SAFE_BOTTOM = 420;
const SAFE_LEFT = 80;
const SAFE_RIGHT = 150;
const TEXT_RIGHT = WIDTH - SAFE_RIGHT;
const GOLD = "#FFD54F";
const PRETENDARD_BOLD_TTF = join(process.cwd(), "assets", "Pretendard-Bold.ttf");
const PRETENDARD_MEDIUM_TTF = join(process.cwd(), "assets", "Pretendard-Medium.ttf");

const h = createElement;

let fontDataPromise: Promise<{ bold: Buffer; medium: Buffer }> | null = null;
function loadFrameFonts(): Promise<{ bold: Buffer; medium: Buffer }> {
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

function clampLine(text: string, max = 28): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}…` : clean;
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
  return lines.slice(0, maxLines);
}

function sceneItems(slide: ReelVideoSlide): string[] {
  const raw = slide.items?.length
    ? slide.items
    : slide.body.split("\n").map((line) => line.replace(/\s+[—-]\s+/, " ").trim()).filter(Boolean);
  return raw.slice(0, 3).map((item) => clampLine(item, 36));
}

function overlayElement(
  slide: ReelVideoSlide,
  index: number,
  total: number,
  hookLabel: string,
): ReactElement {
  const kind = slide.kind ?? (index === 0 ? "hook" : index === total - 1 ? "outro" : "list");
  const progress = Math.max(0.08, (index + 1) / total);
  const counter = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  const headline = wrapLines(slide.title, 12, 3);
  const items = sceneItems(slide);

  const bodyChildren: ReactNode[] = [];
  if (kind === "hook") {
    bodyChildren.push(
      div({ color: GOLD, fontSize: 34, fontWeight: 700, marginBottom: 18 }, slide.eyebrow),
      ...headline.map((line) =>
        div({ color: "#ffffff", fontSize: 78, fontWeight: 700, lineHeight: 1.12, letterSpacing: "-0.04em" }, line),
      ),
      div({ color: "#f0f0f0", fontSize: 36, fontWeight: 500, marginTop: 22, lineHeight: 1.35 }, hookLabel),
    );
  } else if (kind === "beat" && slide.hero) {
    bodyChildren.push(
      div({ color: GOLD, fontSize: 34, fontWeight: 700, marginBottom: 12 }, slide.title),
      div({ color: GOLD, fontSize: 108, fontWeight: 700, lineHeight: 1.02, letterSpacing: "-0.04em" }, clampLine(slide.hero, 12)),
      ...items.slice(0, 2).flatMap((item) =>
        wrapLines(item, 16, 2).map((line) =>
          div({ color: "#ffffff", fontSize: 40, fontWeight: 700, marginTop: 12, lineHeight: 1.25 }, line),
        ),
      ),
    );
  } else if (kind === "outro") {
    bodyChildren.push(
      div({ color: GOLD, fontSize: 34, fontWeight: 700, marginBottom: 16 }, "저장 · 다시 보기"),
      div({ color: "#ffffff", fontSize: 76, fontWeight: 700, lineHeight: 1.12 }, "저장해 두고"),
      div({ color: "#ffffff", fontSize: 76, fontWeight: 700, lineHeight: 1.12 }, "신청할 때 꺼내 보세요"),
      div({ color: "#eeeeee", fontSize: 36, fontWeight: 500, marginTop: 22 }, "keepioo 정책 브리핑"),
    );
  } else {
    bodyChildren.push(
      div({ color: GOLD, fontSize: 34, fontWeight: 700, marginBottom: 16 }, slide.title),
      ...items.flatMap((item) =>
        wrapLines(item, 16, 2).map((line, lineIndex) =>
          div({ display: "flex", flexDirection: "row", alignItems: "flex-start", marginTop: lineIndex === 0 ? 16 : 4 }, [
            div({ color: GOLD, fontSize: 40, fontWeight: 700, marginRight: 14 }, lineIndex === 0 ? "·" : " "),
            div({ color: "#f2f2f2", fontSize: 40, fontWeight: 700, lineHeight: 1.28, maxWidth: TEXT_RIGHT - SAFE_LEFT - 40 }, line),
          ]),
        ),
      ),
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
        right: SAFE_RIGHT,
        top: SAFE_TOP + 16,
        justifyContent: "space-between",
        alignItems: "center",
      }, [
        div({ color: "#ffffff", fontSize: 30, fontWeight: 700 }, "keepioo 정책 브리핑"),
        div({ color: "#ffffff", fontSize: 30, fontWeight: 700 }, counter),
      ]),
      div({
        position: "absolute",
        left: SAFE_LEFT,
        top: 254,
        width: TEXT_RIGHT - SAFE_LEFT,
        height: 4,
        background: "rgba(255,255,255,0.32)",
        borderRadius: 2,
      }),
      div({
        position: "absolute",
        left: SAFE_LEFT,
        top: 254,
        width: Math.round((TEXT_RIGHT - SAFE_LEFT) * progress),
        height: 4,
        background: GOLD,
        borderRadius: 2,
      }),
      div({
        position: "absolute",
        left: SAFE_LEFT,
        right: SAFE_RIGHT,
        top: SAFE_TOP + 90,
        bottom: SAFE_BOTTOM,
        flexDirection: "column",
        justifyContent: "flex-end",
        paddingBottom: 12,
      }, bodyChildren),
    ],
  );
}

function gradientSvg(): Buffer {
  return Buffer.from(`
    <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#000" stop-opacity="0.55"/>
          <stop offset="24%" stop-color="#000" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="bot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="28%" stop-color="#000" stop-opacity="0"/>
          <stop offset="48%" stop-color="#000" stop-opacity="0.28"/>
          <stop offset="62%" stop-color="#000" stop-opacity="0.58"/>
          <stop offset="78%" stop-color="#000" stop-opacity="0.80"/>
          <stop offset="100%" stop-color="#000" stop-opacity="0.94"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#top)"/>
      <rect width="100%" height="100%" fill="url(#bot)"/>
    </svg>
  `);
}

async function renderSlidePng(
  slide: ReelVideoSlide,
  index: number,
  total: number,
  dir: string,
  photoPath: string,
  hookLabel: string,
): Promise<string> {
  ensureHarfbuzzWasm();
  const path = join(dir, `slide-${String(index + 1).padStart(2, "0")}.png`);
  const { bold, medium } = await loadFrameFonts();
  const photo = await sharp(photoPath)
    .rotate()
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "centre" })
    .modulate({ brightness: 0.92, saturation: 0.96 })
    .toBuffer();
  const svg = await satori(overlayElement(slide, index, total, hookLabel), {
    width: WIDTH,
    height: HEIGHT,
    fonts: [
      { name: "Pretendard", data: bold, style: "normal", weight: 700 },
      { name: "Pretendard", data: medium, style: "normal", weight: 500 },
    ],
  });
  await sharp(photo)
    .composite([
      { input: await sharp(gradientSvg()).png().toBuffer() },
      { input: Buffer.from(svg) },
    ])
    .png()
    .toFile(path);
  return path;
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

function probeAudioDurationSeconds(filePath: string): Promise<number> {
  const binary = resolveFfmpegPath();
  if (!binary) return Promise.reject(new Error("ffmpeg-static binary unavailable"));
  return new Promise((resolve, reject) => {
    const child = spawn(binary as string, ["-i", filePath], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", () => {
      const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (!match) return reject(new Error("Unable to parse narration duration"));
      resolve(Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]));
    });
  });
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
    const frames: string[] = [];
    for (let i = 0; i < plan.slides.length; i += 1) {
      frames.push(await renderSlidePng(plan.slides[i], i, plan.slides.length, dir, photos[i].filePath, hookLabel));
    }
    await writeNarrationMp3(buildNarration(plan.slides), narrationPath);
    const narrationDuration = await probeAudioDurationSeconds(narrationPath);
    const durationSeconds = Math.max(18, Math.ceil((narrationDuration + 0.6) * 10) / 10);
    const perSlide = durationSeconds / frames.length;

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
    frames.forEach((frame, index) => {
      inputs.push("-loop", "1", "-t", perSlide.toFixed(3), "-i", frame);
      const fade = index === frames.length - 1 || plan.slides[index + 1]?.kind === "outro"
        ? `,fade=t=out:st=${Math.max(0, perSlide - 0.28).toFixed(2)}:d=0.28`
        : "";
      const fadeIn = plan.slides[index]?.kind === "outro" ? ",fade=t=in:d=0.28" : "";
      filters.push(
        `[${index}:v]scale=${WIDTH}:${HEIGHT},fps=${FPS},trim=duration=${perSlide.toFixed(3)},setpts=PTS-STARTPTS${fadeIn}${fade},format=yuv420p,setsar=1[v${index}]`,
      );
    });
    const concat = frames.map((_, index) => `[v${index}]`).join("");
    filters.push(`${concat}concat=n=${frames.length}:v=1:a=0[v]`);
    const voiceIndex = frames.length;
    const bgmIndex = frames.length + 1;
    filters.push(
      `[${voiceIndex}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=1.08,apad,asplit=2[voice][voiceSC]`,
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
