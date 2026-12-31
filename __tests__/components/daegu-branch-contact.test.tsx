import { afterEach, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import type { ComponentProps } from "react";
import { ApplyActionDetail } from "@/components/policy/apply-action-detail";

vi.mock("@/components/policy/apply-alimtalk-intent", () => ({ ApplyAlimtalkIntent: () => null }));
vi.mock("@/lib/policy/detail-viewer", () => ({ loadDetailViewer: vi.fn() }));

const current = "e103bcc9-9731-470a-af43-bc8282646fca";
const previous = "754656cd-a034-4016-a830-6719cdd86f75";
const title = "운송업(화물,택시) 및 건설장비 운영업 저금리 상생 특별보증";
const host = document.createElement("div");
let root: Root;
function show(overrides: Partial<ComponentProps<typeof ApplyActionDetail>> = {}) {
  root = createRoot(host);
  flushSync(() => root.render(<ApplyActionDetail kind="loan" programId={current} sourcePage={"/loan/" + current}
    title={title + " (대구신용보증재단)"} source="대구신용보증재단" sourceUrl={"https://www.keepioo.com/loan/" + current + "/source"}
    region="대구" district={null} target={null} updatedAt={null} eligibility={null} benefits={null}
    loanAmount={null} interestRate={null} applyMethod="사업장 소재지를 관할하는 대구신용보증재단 지점에 문의하세요."
    applyUrl={null} applyStart={null} applyEnd={null} contactInfo={null} description={null}
    detailedContent={null} selectionCriteria={null} requiredDocuments={null} repaymentPeriod={null}
    dday={null} isClosed={false} guide={null} reviewCheckedAt={null} reviewReviewedAt={null}
    signupViewer={{ loggedIn: false, matchCount: 0 }} {...overrides} />));
}
afterEach(() => root.unmount());

function choose(index: number, value: string) {
  const select = host.querySelectorAll("select")[index];
  expect(select).toBeDefined();
  select.value = value;
  expect(select.value).toBe(value);
  flushSync(() => select.dispatchEvent(new Event("change", { bubbles: true })));
}

const call = () => host.querySelector('a[href^="tel:"]');
it("예전 주소에서도 선택을 바꾸면 앞 지점의 전화번호를 지운다", () => {
  show({ programId: previous, sourcePage: "/loan/" + previous, title });
  expect(call()).toBeNull();
  expect(host.querySelector('a[href="https://www.dgsinbo.or.kr/page/10034/10144.tc"]')).toBeTruthy();
  choose(0, "군위군");
  expect(call()?.getAttribute("href")).toBe("tel:0536015255");
  choose(0, "달서구");
  expect(call()).toBeNull();
  choose(1, "송현동");
  choose(0, "달성군");
  expect(call()).toBeNull();
  choose(0, "달서구");
  expect(call()).toBeNull();
  expect(host.textContent).toContain("금융위 자료 보기");
});

it.each([{ kind: "welfare" as const }, { source: "다른 기관" }, { programId: "다른 상품" },
  { isClosed: true }, { title: "[과거 상품] " + title }, { sourceUrl: null }])("무관하거나 종료된 상품 제외 %o", extra => {
  show(extra);
  expect(host.querySelector("select")).toBeNull();
});

// 공식 관할표를 지점별로 나누어 선택 결과와 전화번호를 따로 확인한다.
const cases = [
  ["동지점", "053-982-7500", "동구", ""],
  ["서지점", "053-571-2500", "서구", ""],
  ["남지점", "053-473-2600", "남구", ""],
  ["남지점", "053-473-2600", "달서구", "송현동"],
  ["남지점", "053-473-2600", "달성군", "가창면"],
  ["북지점", "053-601-5255", "북구", ""],
  ["북지점", "053-601-5255", "군위군", ""],
  ["중앙지점", "053-256-0300", "중구", ""],
  ["수성지점", "053-744-6500", "수성구", ""],
  ["달서남지점", "053-639-4343", "달서구", "월성동 진천동 상인동 도원동 본동 월암동 대천동 유천동 대곡동"],
  ["달서남지점", "053-639-4343", "달성군", "화원읍 논공읍 옥포읍 현풍읍 유가읍 구지면"],
  ["달서북지점", "053-560-6400", "달서구", "성당동 두류동 본리동 감삼동 장기동 용산동 이곡동 신당동 장동 호산동 파호동 갈산동 호림동"],
  ["달서북지점", "053-560-6400", "달성군", "다사읍 하빈면"],
].flatMap(([branch, phone, district, towns]) => towns.split(" ").map(town => [district, town, branch, phone]));

it.each(cases)("%s %s 관할은 %s", (district, town, branch, phone) => {
  show();
  choose(0, district);
  if (town) choose(1, town);
  else expect(host.querySelectorAll("select")).toHaveLength(1);
  expect(call()?.textContent).toContain(branch);
  expect(call()?.textContent).toContain(phone);
  expect(call()?.getAttribute("href")).toBe("tel:" + phone.replaceAll("-", ""));
});
