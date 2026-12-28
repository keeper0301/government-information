import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/collect-news/route";
import { computeDedupeHash } from "@/lib/news-dedupe";
import { collectKoreaKrTopics, TOPIC_CATEGORIES, parseNewsList } from "@/lib/news-collectors/korea-kr-topics";

describe("korea.kr topics parser", () => {
  it("parses current policy/visual keyword-news links", () => {
    const html = `
      <div class="rediscover"><div class="list_type focus"><ul>
        <li>
          <a href="/multi/visualNewsView.do?newsId=148969847&amp;pWiseKeyword=keywordNews">
            <span class="thumb"><img src="https://www.korea.kr/newsWeb/resources/attaches/2026.08/11/card.jpg" alt="" /></span>
            <span class="text">
              <strong> 성장의 온기를 곳곳으로 전합니다 </strong>
              <span class="lead">전통시장 환경 개선과 소상공인 지원 내용을 안내합니다.</span>
              <span class="source"><span>2026.08.11</span><span>중소벤처기업부</span></span>
            </span>
          </a>
        </li>
        <li>
          <a href="/news/policyNewsView.do?newsId=148968619&amp;pWiseKeyword=keywordNews">
            <span class="thumb"><img src="https://www.korea.kr/newsWeb/resources/attaches/2026.07/22/photo.jpg" alt="" /></span>
            <span class="text">
              <strong> 정부, 예금토큰 민간 인프라 본격 확산 </strong>
              <span class="lead">소상공인 수수료 부담 완화 등 실질 성과를 창출합니다.</span>
              <span class="source"><span>2026.07.22</span><span>과학기술정보통신부</span></span>
            </span>
          </a>
        </li>
        <li>
          <a href="/news/customizedNewsView.do?newsId=148970016&amp;keyType=KW01">
            <span class="thumb"><img src="https://www.korea.kr/newsWeb/resources/attaches/2026.08/13/home.jpg" alt="" /></span>
            <span class="text">
              <strong><span class="category">청년·대학생</span> 수도권에 23만 호 추가 공급</strong>
              <span class="lead">청년 주거지원 3종 세트를 출시합니다.</span>
              <span class="source"><span>2026.08.13</span><span>국토교통부</span></span>
            </span>
          </a>
        </li>
      </ul></div></div>
    `;

    const items = parseNewsList(html);

    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({
      newsId: "148969847",
      sourceUrl:
        "https://www.korea.kr/multi/visualNewsView.do?newsId=148969847&pWiseKeyword=keywordNews",
      title: "성장의 온기를 곳곳으로 전합니다",
      ministry: "중소벤처기업부",
      publishedAt: "2026-08-11T00:00:00.000Z",
    });
    expect(items[1]).toMatchObject({
      newsId: "148968619",
      sourceUrl:
        "https://www.korea.kr/news/policyNewsView.do?newsId=148968619&pWiseKeyword=keywordNews",
      ministry: "과학기술정보통신부",
      publishedAt: "2026-07-22T00:00:00.000Z",
    });
    expect(items[2]).toMatchObject({
      newsId: "148970016",
      sourceUrl: "https://www.korea.kr/news/customizedNewsView.do?newsId=148970016&keyType=KW01",
      title: "수도권에 23만 호 추가 공급",
      ministry: "국토교통부",
      publishedAt: "2026-08-13T00:00:00.000Z",
    });
  });
});


const mocks = vi.hoisted(() => ({ from: vi.fn(), fetch: vi.fn(), notify: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: mocks.from }) }));
vi.mock("@/lib/collectors", () => ({ fetchWithTimeout: mocks.fetch }));
vi.mock("@/lib/news-collectors/korea-kr", () => ({ collectKoreaKr: async () => ({ total: 0, errors: 0 }) }));
vi.mock("@/lib/email", () => ({ notifyCronFailure: mocks.notify }));
vi.mock("@/lib/cron-auth", () => ({ authorizeCronRequest: () => null }));

const card = (id: string, title: string) =>
  `<a href="/news/policyNewsView.do?newsId=${id}"><strong>${title}</strong></a>`;
const first = card("148000001", "농촌 청년 정착 지원");
const second = card("148000002", "도시 철도 개통");
const failure = { data: null, error: { message: "민감한 내부 오류" } };
const existing = vi.fn(), hashes = vi.fn(), insert = vi.fn(), update = vi.fn(), log = vi.fn();
const run = () => GET(new Request("https://example.org") as Parameters<typeof GET>[0]);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.notify.mockResolvedValue(undefined);
  mocks.fetch.mockImplementation(async () => new Response(first));
  for (const read of [existing, hashes]) read.mockResolvedValue({ data: [], error: null, count: 0 });
  for (const write of [insert, update]) write.mockResolvedValue({ data: [{ id: 1 }], error: null });
  log.mockResolvedValue({ error: null });
  mocks.from.mockImplementation(table => table === "source_fetch_log" ? { upsert: log } : {
    select: () => ({ in: existing, gte: () => ({ not: () => ({ order: () => ({
      order: () => ({ range: hashes }),
    }) }) }) }),
    update: (values: unknown) => ({ eq: () => ({ select: () => update(values) }) }),
    upsert: (rows: unknown) => ({ select: () => insert(rows) }),
  });
});

it("같은 기사가 여러 주제에 있어도 한 번만 저장한다", async () => {
  expect(await collectKoreaKrTopics()).toMatchObject({ fetched: 1, inserted: 1, errors: 0 });
  expect(insert).toHaveBeenCalledTimes(1);
  expect(insert.mock.calls[0][0][0].topic_categories).toHaveLength(TOPIC_CATEGORIES.length);
});
it.each([["기존 기사", existing], ["중복", hashes]] as const)("%s 조회 실패 시 신규 저장을 차단한다", async (_, read) => {
  read.mockResolvedValue(failure);
  const result = await collectKoreaKrTopics();
  expect(insert).not.toHaveBeenCalled();
  expect(result).toMatchObject({ fetched: 1, inserted: 0, errors: 1 });
  expect(log.mock.calls[0][0].last_error).toBeTruthy();
});
it("저장 거부를 정상 수집으로 반환하지 않고 내부 메시지를 숨긴다", async () => {
  insert.mockResolvedValue(failure);
  const response = await run();
  expect(response.status).toBe(500);
  const body = await response.json();
  expect(body.topics).toMatchObject({ fetched: 1, inserted: 0, errors: 1 });
  expect(log.mock.calls[0][0]).toMatchObject({ last_collected_count: 1, last_error: expect.any(String) });
  expect(mocks.notify).toHaveBeenCalledTimes(1);
  expect(JSON.stringify([body, log.mock.calls, mocks.notify.mock.calls])).not.toContain("민감한 내부 오류");
});
it("동시 저장으로 이미 존재하는 주소는 오류 없이 중복으로 집계한다", async () => {
  insert.mockResolvedValue({ data: [], error: null });
  expect(await collectKoreaKrTopics()).toMatchObject({ inserted: 0, skippedConflict: 1, errors: 0 });
  expect(log.mock.calls[0][0].last_error).toBeNull();
});
it("기존 주제 갱신 실패와 신규 저장 성공을 함께 보존한다", async () => {
  mocks.fetch.mockImplementation(async () => new Response(first + second));
  existing.mockResolvedValue({ data: [{ id: 1, source_id: "148000001", topic_categories: ["기존"] }] });
  update.mockResolvedValue(failure);
  expect(await collectKoreaKrTopics()).toMatchObject({ fetched: 2, inserted: 1, updated: 0, errors: 1 });
  expect(update.mock.calls[0][0].topic_categories).toContain("기존");
  expect(insert.mock.calls[0][0]).toHaveLength(1);
});
it("기록 저장 자체가 실패해도 이미 저장한 실적을 지우지 않는다", async () => {
  log.mockResolvedValue(failure);
  mocks.notify.mockRejectedValue(new Error("알림 실패"));
  const response = await run();
  expect(response.status).toBe(500);
  expect((await response.json()).topics).toMatchObject({ inserted: 1, errors: 1 });
  expect(insert).toHaveBeenCalledTimes(1);
});
it("전체 빈 응답은 성공으로 표시하지 않는다", async () => {
  mocks.fetch.mockImplementation(async () => new Response(""));
  expect((await run()).status).toBe(502);
  expect(log.mock.calls[0][0].last_error).toBe("parsed_zero_items");
});
it("이전에 수집한 제목과 이번에 겹친 제목을 구분한다", async () => {
  mocks.fetch.mockImplementation(async () => new Response(first + second + card("148000003", "도시 철도 개통")));
  hashes.mockResolvedValue({ count: 1, data: [{ dedupe_hash: computeDedupeHash("농촌 청년 정착 지원") }] });
  expect(await collectKoreaKrTopics()).toMatchObject({ skippedDup: 1, skippedBatchDup: 1, inserted: 1, errors: 0 });
});
it("이미 분류가 같은 기사는 수정하지 않고 조회 성공으로 기록한다", async () => {
  existing.mockResolvedValue({ data: [{ id: 1, source_id: "148000001", topic_categories: TOPIC_CATEGORIES.map(c => c.name) }] });
  expect(await collectKoreaKrTopics()).toMatchObject({ unchanged: 1, updated: 0, inserted: 0, errors: 0 });
  expect(update).not.toHaveBeenCalled();
  expect(log.mock.calls[0][0]).toMatchObject({ last_collected_count: 1, last_error: null });
});
it("일부 주제 조회 실패는 저장 실패와 구분한다", async () => {
  mocks.fetch.mockRejectedValueOnce(new Error("통신 실패"));
  const response = await run();
  expect(await response.json()).toMatchObject({ status: "partial", topics: { inserted: 1, categoryErrors: 1, storageErrors: 0 } });
});
it("기존 기사 조회가 일부만 반환되면 중복 생성을 막는다", async () => {
  existing.mockResolvedValue({ data: [], count: 1 });
  expect(await collectKoreaKrTopics()).toMatchObject({ storageErrors: 1, inserted: 0 });
  expect(insert).not.toHaveBeenCalled();
});
it("서버가 잘라낸 다음 쪽에 같은 기사가 있으면 저장하지 않는다", async () => {
  hashes.mockResolvedValueOnce({ count: 2, data: [{ dedupe_hash: "가나" }] })
    .mockResolvedValueOnce({ count: 2, data: [{ dedupe_hash: computeDedupeHash("농촌 청년 정착 지원") }] });
  expect(await collectKoreaKrTopics()).toMatchObject({ skippedDup: 1, inserted: 0, errors: 0 });
  expect(insert).not.toHaveBeenCalled();
});
it("중복 비교 자료 중 다음 쪽이 비면 무한 반복하거나 저장하지 않는다", async () => {
  hashes.mockResolvedValueOnce({ count: 2, data: [{ dedupe_hash: "가나" }] })
    .mockResolvedValueOnce({ count: 2, data: [] });
  expect(await collectKoreaKrTopics()).toMatchObject({ storageErrors: 1, inserted: 0 });
  expect(insert).not.toHaveBeenCalled();
});
