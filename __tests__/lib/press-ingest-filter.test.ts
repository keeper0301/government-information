import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { getPressIngestCandidates, getPressIngestKpi, getPressDiscovery } from "@/lib/press-ingest/filter";

// 실제 요청 대신 조회 조건을 순서대로 적용합니다. 처리된 후보가 한도를 차지하는 경우도 재현합니다.
const db = vi.hoisted(() => ({ rows: [] as Record<string, string | boolean | null>[], fail: false }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (table: string) => {
  let rows = table === "news_posts" ? [...db.rows] : [];
  let linked = false;
  const q = {
    select(fields: string) { linked = fields.includes("press_ingest_candidates("); return q; },
    eq(k: string, v: unknown) { rows = rows.filter(r => r[k] === v); return q; },
    is(k: string, v: unknown) {
      if (k === "press_ingest_candidates" && !linked) throw Error("연결 조회 누락");
      return q.eq(k, v);
    },
    not() { return q; },
    like(k: string, v: string) { rows = rows.filter(r => String(r[k]).startsWith(v.slice(0,-1))); return q; },
    filter(k: string, op: string, pattern: string) {
      expect(op).toBe("match");
      rows = rows.filter(r => new RegExp(pattern).test(String(r[k] ?? "")));
      return q;
    },
    gte(k: string, v: string) { rows = rows.filter(r => String(r[k]) >= v); return q; },
    lte(k: string, v: string) { rows = rows.filter(r => String(r[k]) <= v); return q; },
    or(conditions: string) {
      rows = rows.filter(r => conditions.split(",").some(cond => {
        const [, k, op, value] = cond.match(/^([\w_]+)\.(\w+)\.(.*)$/)!;
        if (op === "gte") return String(r[k]) >= value;
        if (op !== "ilike") throw Error(cond);
        return new RegExp("^" + value.replaceAll("%", ".*") + "$").test(String(r[k]));
      }));
      return q;
    },
    order() { return q; },
    limit(n: number) { rows = rows.slice(0,n); return q; },
    then(resolve: (v: unknown) => unknown) {
      return Promise.resolve({ data: rows, count: rows.length, error: db.fail ? { message: "조회 오류" } : null }).then(resolve);
    },
  };
  return q;
} }) }));

const local = { id: "양산", title: "농식품 바우처 신청 접수", ministry: "양산시청", body: "원문",
  is_hidden: false, source_code: "local-press-yangsan", license: "KOGL-Type1", press_ingest_candidates: null,
  published_at: "2026-12-23T15:00:00.000Z", created_at: "2026-12-25T01:17:30.000Z" };
const news = { ...local, id: "기사", ministry: "경상남도", source_code: "naver-news-gyeongnam",
  license: "naver-news-api", body: null, published_at: local.created_at };
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-25T06:30:00Z"));
  db.fail = false; db.rows = [news, local];
});
afterEach(() => vi.useRealTimers());

it("공식 원문이 늦게 들어와도 시청·구청 이름과 무관하게 찾는다", async () => {
  db.rows.push({ ...local, id: "강동", ministry: "강동구청", source_code: "local-press-gangdong" });
  expect((await getPressIngestCandidates(24)).map(r => r.id)).toEqual(["양산","강동"]);
});

it("처리 여부를 한도보다 먼저 적용하고 대기 건수와 일치시킨다", async () => {
  db.rows.unshift({ ...local, id: "기존", press_ingest_candidates: "confirmed" });
  expect((await getPressIngestCandidates(24, 1, true)).map(r => r.id)).toEqual(["양산"]);
  expect(await getPressIngestKpi()).toMatchObject({ candidates_24h: 2, unclassified_24h: 1 });
});

it("본문 없는 검색 결과는 참고 목록에만 둔다", async () => {
  expect((await getPressDiscovery(24)).map(r => r.id)).toEqual(["기사"]);
});

it("과거·미래·숨김·공백 본문·출처 불명·신청 신호 없는 자료는 제외한다", async () => {
  db.rows = [{ published_at: "2026-12-17T00:00:00Z" }, { published_at: "2026-12-26T00:00:00Z" },
    { is_hidden: true }, { body: "  " }, { body: null }, { source_code: "other" },
    { license: "naver-news-api" }, { title: "회의 소식" }].map(r => ({ ...local, ...r }));
  expect(await getPressIngestCandidates(24)).toEqual([]);
});

it("조회 장애를 후보가 없는 정상 실행으로 기록하지 않는다", async () => {
  db.fail = true;
  await expect(getPressIngestCandidates(168, 200, true)).rejects.toThrow();
});

it("제목에 신청 단서가 뚜렷한 미처리 원문을 먼저 보고 중복 없이 채운다", async () => {
  db.rows = [{ ...local, id: "발표", title: "지원금 확대 계획" }, local,
    { ...local, id: "모집", title: "지원 대상 모집" }];
  const rows = await getPressIngestCandidates(168, 3, true);
  expect(rows.map(row => row.id)).toEqual(["양산", "모집", "발표"]);
});
