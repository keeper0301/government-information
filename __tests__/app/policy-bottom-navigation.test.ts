import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const layout = readFileSync("android/app/src/main/java/com/keepioo/app/PolicyAppLayout.java", "utf8");

it("선택한 탭은 글자색 외에 상단 표시로 구분한다", () => {
  expect(layout).toContain("tab.setSelected(selected)");
  expect(layout).toContain("tab.setCompoundDrawablesWithIntrinsicBounds(null, indicator, null, null)");
  expect(layout).toContain("tab.setMinHeight(dp(tab, 56))");
  expect(layout).toContain("save.setMinHeight(dp(save, 48))");
});

it("네 메뉴와 저장 동작, 키보드 및 광고 여백을 유지한다", () => {
  for (const name of ["홈", "정책 찾기", "정책뉴스", "저장"]) {
    expect(layout).toContain('tab(navigation, "' + name + '"');
  }
  expect(layout).toContain("togglePolicy.run()");
  expect(layout).toContain("WindowInsetsCompat.Type.ime()");
  expect(layout).toContain("adLayout.bottomMargin = gap");
});
