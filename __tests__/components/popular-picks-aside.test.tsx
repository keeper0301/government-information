import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PopularPicksAside, type PopularPick } from "@/components/popular-picks-aside";

function label(values: Partial<PopularPick>) {
  const pick: PopularPick = {
    id: "demo", kind: "welfare", title: "창업 지원", apply_end: null, view_count: 12, ...values,
  };
  const html = renderToStaticMarkup(<PopularPicksAside picks={[pick]} isLoggedIn />);
  const link = new DOMParser().parseFromString(html, "text/html").querySelector("ol a")!;
  expect(link.getAttribute("href")).toBe("/" + pick.kind + "/demo");
  return link.querySelectorAll("span > span > span")[1]?.textContent;
}

it("인기 정책의 미확인 기간과 명시된 상시 모집을 구분한다", () => {
  expect(label({})).toBe("신청 기간 미확인");
  expect(label({ kind: "loan", title: "상시 근로자 대출" })).toBe("신청 기간 미확인");
  expect(label({ title: "창업 지원 (상시 모집)" })).toBe("상시 모집");
  expect(label({ title: "창업 지원 상시 모집 종료" })).toBe("신청 기간 미확인");
});

it("실제 마감일이 있으면 해당 날짜를 우선한다", () => {
  const dated = { title: "창업 지원 (상시 모집)", apply_end: "2027-03-12" };
  expect(label({ ...dated, dday: 0 })).toBe("오늘 마감");
  expect(label({ ...dated, dday: 3 })).toBe("D-3");
  expect(label({ ...dated, dday: 10 })).toBe("3월 12일 마감");
});
