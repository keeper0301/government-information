import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ensureHarfbuzzWasm, resolveHarfbuzzWasmPath } from "@/lib/instagram/reel-harfbuzz";

describe("reel harfbuzz wasm", () => {
  it("resolves hb.wasm from node_modules instead of the bundled route directory", () => {
    const wasm = resolveHarfbuzzWasmPath();
    expect(wasm).toBeTruthy();
    expect(wasm).toContain("harfbuzzjs");
    expect(existsSync(wasm!)).toBe(true);
    expect(ensureHarfbuzzWasm()).toBe(wasm);
  });
});
