import { describe, expect, it } from "vitest";
import {
  clampWithoutStackedEllipsis,
  fitWrappedText,
  measureOverlayText,
  wrapKeepAll,
} from "@/lib/instagram/overlay-text";

describe("overlay text fitting", () => {
  it("wraps Hangul only on spaces and never splits 지원합니다", () => {
    const text = "보은군 청년 소상공인에게 월 최대 30만원의 점포 임차료를 지원합니다.";
    const lines = wrapKeepAll(text, 520, 36, 600);
    expect(lines.join(" ")).toContain("지원합니다");
    expect(lines.some((line) => /지원합니$/.test(line))).toBe(false);
    expect(lines.some((line) => /^다/.test(line))).toBe(false);
    for (const line of lines) {
      expect(measureOverlayText(line, 36, 600)).toBeLessThanOrEqual(522);
    }
  });

  it("keeps interpunct tokens such as 이·미용권 on one line", () => {
    const lines = wrapKeepAll("저소득 어르신은 이·미용권을 받을 수 있습니다.", 420, 52, 600);
    expect(lines.some((line) => line.includes("이·미용권을"))).toBe(true);
    expect(lines.some((line) => /이·$/.test(line))).toBe(false);
  });

  it("shrinks font size so a long hero stays on one line", () => {
    const fitted = fitWrappedText({
      text: "월 최대 30만원",
      maxWidth: 920,
      maxLines: 1,
      maxSize: 128,
      minSize: 92,
      weight: 800,
    });
    expect(fitted.lines).toHaveLength(1);
    expect(fitted.fontSize).toBeGreaterThanOrEqual(92);
    expect(fitted.fontSize).toBeLessThanOrEqual(128);
  });

  it("never appends ellipsis after a period, comma, or existing ellipsis", () => {
    expect(clampWithoutStackedEllipsis("점포 임차료를 지원합니다.", 18)).not.toMatch(/\.{3,}|…|\.\.\.\./);
    expect(clampWithoutStackedEllipsis("지원합니다....", 40)).toBe("지원합니다.");
    expect(clampWithoutStackedEllipsis("대상, 지원, 신청…", 40)).not.toMatch(/…$/);
  });
});
