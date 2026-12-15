import { expect, it, vi } from "vitest";
import collector from "@/lib/collectors/youth-v2";
import { fetchWithTimeout } from "@/lib/collectors";

vi.mock("@/lib/collectors", () => ({ fetchWithTimeout: vi.fn() }));

// 실제 외부 요청 없이 수집부터 변환까지 확인한다.
async function collect(areas: string, age = "") {
  vi.mocked(fetchWithTimeout).mockResolvedValueOnce(new Response(
    `<totalCnt>1</totalCnt><youthPolicy><bizId>1</bizId>
     <polyBizSjnm>울산관광기업지원센터 운영</polyBizSjnm>
     <stdg_nm>${areas}</stdg_nm><ageInfo>${age}</ageInfo></youthPolicy>`,
  ));
  for await (const item of collector.fetch({ lastFetchedAt: null })) return item;
  throw new Error("수집 결과 누락");
}

it("울산 다섯 구군 전체와 연령 제한 없음이 유지된다", async () => {
  const areas = ["중구","남구","동구","북구","울주군"].map(name => "울산광역시 " + name);
  expect(await collect(areas.join(","), "제한없음")).toMatchObject({
    region: "울산광역시", target: "연령 제한 없음", ageTags: ["전연령"],
  });
});

it("일부 구만 있는 경우 중복을 빼고 지역과 나이 조건을 보존한다", async () => {
  expect(await collect("울산광역시 중구, 울산광역시 남구,울산광역시 중구", "청년 19~39세"))
    .toMatchObject({ region: "울산광역시 중구, 울산광역시 남구", target: "청년 19~39세", ageTags: ["청년"] });
});

it("나이가 비어 있으면 청년으로 단정하지 않는다", async () => {
  expect(await collect("울산광역시 중구")).toMatchObject({
    region: "울산광역시 중구", target: "지원 대상은 원문 확인", ageTags: [],
  });
});
