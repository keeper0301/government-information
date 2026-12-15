import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

// 안드로이드가 실제 화면에 넣는 코드를 읽어 웹과 앱의 표시 차이를 검사합니다.
const source = readFileSync(new URL("./app/src/main/java/com/keepioo/app/SubscriptionNavigation.java", import.meta.url), "utf8");
const script = source.split('HIDE_PURCHASE_LINKS = """')[1].split('"""')[0].replaceAll("\\\\", "\\");
const page = new JSDOM('<main><button>공유하기</button><a href="/welfare/abc/draft">신청서 초안</a></main>',
  { url: "https://www.keepioo.com/welfare/abc", runScripts: "outside-only" });
const { document } = page.window;
const link = document.querySelector("a");
try {
  assert.equal(link.style.display, "");
  page.window.eval(script);
  assert.equal(link.style.display, "none");
  assert.equal(document.querySelector("button").style.display, "");
  for (const path of ["/loan/abc/draft/?ref=test", "/login?next=%2Fwelfare%2Fa%2Fdraft", "/pricing", "/checkout/pay"]) {
    link.setAttribute("href", path);
    await Promise.resolve();
    assert.equal(link.style.display, "none", path);
  }
  for (const path of ["/loan/abc", "/welfare/abc", "/news/draft", "https://example.com/loan/abc/draft"]) {
    link.setAttribute("href", path);
    await Promise.resolve();
    assert.equal(link.style.display, "", path);
  }
  console.log("앱의 유료 신청서 링크 차단과 일반 링크 유지 확인");
} finally {
  page.window.close();
}
