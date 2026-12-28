import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { collectKoreaKrTopics, TOPIC_CATEGORIES } from "@/lib/news-collectors/korea-kr-topics";
import { computeDedupeHash } from "@/lib/news-dedupe";

const mocks = vi.hoisted(() => ({ from: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: mocks.from }) }));
vi.mock("@/lib/collectors", () => ({ fetchWithTimeout: mocks.fetch }));

function card(id: string, title: string, day = "2026.12.28") {
  return `<a href="/news/policyNewsView.do?newsId=${id}"><strong>${title}</strong>
    <span class="lead">정책을 설명하는 본문입니다.</span>
    <span class="source"><span>${day}</span><span>교육부</span></span></a>`;
}

const topic = card("148000001", "기존 청년 지원");
const training = card("148000002", "내일배움카드 직업훈련 확대");
const exam = card("148000003", "국가 공무원 시험 변경");
const rice = card("148000004", "복지용 쌀 공급 확대");
const pages = new Map<number, string>();
const existing = vi.fn(), recent = vi.fn(), insert = vi.fn(), update = vi.fn(), log = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-28T02:00:00Z"));
  pages.clear();
  pages.set(1, topic + training);
  pages.set(2, training + exam);
  pages.set(3, rice);
  mocks.fetch.mockImplementation(async (url: string) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname === "/news/customizedNewsList.do") return new Response(topic);
    const body = pages.get(Number(searchParams.get("pageIndex")));
    return body === undefined ? new Response("", { status: 503 }) : new Response(body);
  });
  existing.mockResolvedValue({ data: [], count: 0 });
  recent.mockResolvedValue({ data: [], count: 0 });
  log.mockResolvedValue({ error: null });
  insert.mockImplementation(rows => ({ select: () => ({ data: rows.map((_: unknown, id: number) => ({ id })) }) }));
  update.mockReturnValue({ eq: () => ({ select: () => ({ data: [{ id: 1 }] }) }) });
  mocks.from.mockImplementation(table => table === "source_fetch_log" ? { upsert: log } : {
    select: () => ({ in: existing, gte: () => ({ not: () => ({ order: () => ({
      order: () => ({ range: recent }),
    }) }) }) }),
    update, upsert: insert,
  });
});
afterEach(() => vi.useRealTimers());

it("15개 주제와 전체 3쪽을 합치되 원문 번호별로 한 번만 저장한다", async () => {
  const result = await collectKoreaKrTopics();
  expect(result).toMatchObject({ categories: 15, fetched: 4, inserted: 4, errors: 0,
    policyList: { pages: 3, added: 3, duplicates: 2, failedPages: [] } });
  const urls = mocks.fetch.mock.calls.map(([url]) => url).filter(url => url.includes("policyNewsList"));
  expect(urls).toEqual([1, 2, 3].map(n => "https://www.korea.kr/news/policyNewsList.do?pageIndex=" + n));
  const rows = insert.mock.calls[0][0];
  expect(rows[0].topic_categories).toHaveLength(TOPIC_CATEGORIES.length);
  expect(rows[1]).toMatchObject({ source_id: "148000002", topic_categories: [],
    source_url: "https://www.korea.kr/news/policyNewsView.do?newsId=148000002" });
  expect(log.mock.calls[0][0]).toMatchObject({ last_collected_count: 4, last_error: null });
});

it("전체 목록에서 과거·미래·날짜 누락·없는 날짜와 다른 도메인은 제외한다", async () => {
  pages.set(1, card("148000005", "이전 기사", "2026.12.21") + card("148000006", "미래", "2026.12.29"));
  pages.set(2, card("148000007", "오류", "2026.11.55") + card("148000008", "누락", ""));
  pages.set(3, training.replace('href="/', 'href="https://example.org/') + card("148000009", "최근 소식", "2026.12.22"));
  expect(await collectKoreaKrTopics()).toMatchObject({ inserted: 2, policyList: { excluded: 5 } });
  expect(insert.mock.calls[0][0].map((row: { source_id: string }) => row.source_id)).toEqual(["148000001", "148000009"]);
});

it("한 쪽이 실패하면 다른 쪽과 기존 주제를 보존하고 실패한 쪽을 기록한다", async () => {
  pages.delete(2);
  expect(await collectKoreaKrTopics()).toMatchObject({ inserted: 3, errors: 1, categoryErrors: 0,
    policyList: { failedPages: [2] } });
  expect(log.mock.calls[0][0].last_error).toContain("2");
});

it("빈 화면과 전체 목록 장애가 기존 주제 수집을 막지 않는다", async () => {
  pages.clear();
  pages.set(1, "<html>점검 중</html>");
  expect(await collectKoreaKrTopics()).toMatchObject({ inserted: 1, errors: 3, policyList: { failedPages: [1, 2, 3] } });
});

it("전체 목록에서 원문 번호만 다르고 제목이 같은 기사도 한 번만 저장한다", async () => {
  pages.set(3, card("148000005", "내일배움카드 직업훈련 확대"));
  expect(await collectKoreaKrTopics()).toMatchObject({ inserted: 3, skippedBatchDup: 1 });
});

it("같은 자료를 다시 수집해도 이미 저장된 기사를 새로 만들지 않는다", async () => {
  await collectKoreaKrTopics();
  const rows = insert.mock.calls[0][0];
  existing.mockResolvedValue({ data: rows, count: rows.length });
  expect(await collectKoreaKrTopics()).toMatchObject({ inserted: 0, updated: 0, unchanged: 4 });
  expect(insert).toHaveBeenCalledTimes(1);
});

it("전체 목록 쪽마다 반복되는 추천 카드가 본문 없는 경우에도 실제 본문을 보존한다", async () => {
  pages.set(1, training.replace(/<span class="lead">.*?<\/span>/, ""));
  await collectKoreaKrTopics();
  expect(insert.mock.calls[0][0][1].body).toBe("정책을 설명하는 본문입니다.");
});

it("저장된 기사의 주제와 공유 주소를 덮어쓰지 않고 기존 제목 중복도 제외한다", async () => {
  existing.mockResolvedValue({ count: 1, data: [{ id: 10, source_id: "148000002", topic_categories: ["기존 분류"] }] });
  recent.mockResolvedValue({ count: 1, data: [{ dedupe_hash: computeDedupeHash("복지용 쌀 공급 확대") }] });
  expect(await collectKoreaKrTopics()).toMatchObject({ inserted: 2, unchanged: 1, skippedDup: 1 });
  expect(update).not.toHaveBeenCalled();
  expect(insert.mock.calls[0][0].map((row: { source_id: string }) => row.source_id)).toEqual(["148000001", "148000003"]);
});
