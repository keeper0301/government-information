// ============================================================
// HarfBuzz WASM locator for satori on Vercel
// ============================================================
// satori 0.33+ shapes text with harfbuzzjs. The Emscripten loader opens
// hb.wasm next to __dirname. Next.js webpack bundles satori into the
// route chunk, so production looks for:
//   /var/task/.next/server/app/api/cron/instagram-reels-render/hb.wasm
// Tracing never emits that file. We keep harfbuzzjs/satori external and
// also copy the wasm beside the compiled route as a fallback.
// ============================================================

import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

export function resolveHarfbuzzWasmPath(): string | null {
  const candidates = [
    join(process.cwd(), "node_modules", "harfbuzzjs", "hb.wasm"),
    join("/var/task", "node_modules", "harfbuzzjs", "hb.wasm"),
    join(process.cwd(), ".next", "server", "app", "api", "cron", "instagram-reels-render", "hb.wasm"),
    join("/var/task", ".next", "server", "app", "api", "cron", "instagram-reels-render", "hb.wasm"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

export function ensureHarfbuzzWasm(): string {
  const source = resolveHarfbuzzWasmPath();
  if (!source) {
    throw new Error("harfbuzzjs hb.wasm is missing from the serverless bundle");
  }
  const destinations = [
    join(process.cwd(), ".next", "server", "app", "api", "cron", "instagram-reels-render", "hb.wasm"),
    join("/var/task", ".next", "server", "app", "api", "cron", "instagram-reels-render", "hb.wasm"),
  ];
  for (const dest of destinations) {
    if (dest === source || existsSync(dest)) continue;
    try {
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(source, dest);
    } catch {
      // Destination may be read-only; the node_modules copy is enough when packages stay external.
    }
  }
  return source;
}
