import { describe, expect, it } from "vitest";
import { savedSearchAlertDraft } from "@/lib/alerts/saved-search";

describe("저장 검색으로 만드는 신규 정책 알림", () => {
  it("지원되는 조건만 가져오고 지원하지 않는 대상을 안내한다", () => {
    expect(savedSearchAlertDraft({
      from: "saved-search", region: "광주", age: "청년", category: "주거", target: "청년 가구", q: " 월세 ",
    })).toEqual({
      regionTags: ["전남광주통합특별시"], ageTags: ["청년"], benefitTags: ["주거"], keyword: "월세", ignored: ["대상"],
    });
  });

  it("일반 진입과 지원하지 않는 조건을 구분한다", () => {
    expect(savedSearchAlertDraft({ region: "서울" })).toBeNull();
    expect(savedSearchAlertDraft({ from: "saved-search", region: "없는 지역", age: "지원하지 않는 연령" }))
      .toEqual({ regionTags: [], ageTags: [], benefitTags: [], keyword: "", ignored: ["지역", "연령"] });
  });
});
