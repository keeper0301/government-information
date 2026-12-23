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

const ROUTE_WASM_DIRS = [
  ["api", "cron", "instagram-reels-render"],
  ["api", "instagram-card", "[slug]", "[index]"],
];

function routeWasmCandidates(): string[] {
  const roots = [process.cwd(), "/var/task"];
  const paths: string[] = [];
  for (const root of roots) {
    for (const parts of ROUTE_WASM_DIRS) {
      paths.push(join(root, ".next", "server", "app", ...parts, "hb.wasm"));
    }
  }
  return paths;
}

export function resolveHarfbuzzWasmPath(): string | null {
  const candidates = [
    join(process.cwd(), "node_modules", "harfbuzzjs", "hb.wasm"),
    join("/var/task", "node_modules", "harfbuzzjs", "hb.wasm"),
    ...routeWasmCandidates(),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

export function ensureHarfbuzzWasm(): string {
  const source = resolveHarfbuzzWasmPath();
  if (!source) {
    throw new Error("harfbuzzjs hb.wasm is missing from the serverless bundle");
  }
  for (const dest of routeWasmCandidates()) {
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
