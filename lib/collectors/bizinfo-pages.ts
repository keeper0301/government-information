import { createHash } from "node:crypto";
import { extractBizinfoItems, type BizinfoItem } from "./bizinfo-items";

// 별도 표를 만들지 않고 기업마당의 마지막 번호 칸에 중단 중인 쪽의 확인값만 임시 보관한다.
export type BizinfoProgress = {
  saved: string | null;
  commit: (marker: string) => Promise<void>;
};

const size = 100;
const prefix = "bizinfo-pages-v1:";
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function requestPage(url: URL, until: number, scheduled: boolean) {
  for (let attempt = 0; ; attempt++) {
    const available = until - Date.now();
    if (available < 1000) throw new Error("기업마당 실행 시간 부족");
    let status = 0;
    let body: string | undefined;
    try {
      const response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(Math.min(18000, available)), redirect: "error",
        headers: { "User-Agent": "Mozilla/5.0 keepioo-bot (+https://www.keepioo.com)" },
      });
      status = response.status;
      if (response.ok) body = await response.text();
      else await response.body?.cancel().catch(() => {});
    } catch {
      // 주소에 인증 정보가 있으므로 통신 예외의 원문을 전달하지 않는다.
      status = 0;
    }
    if (body !== undefined) {
      try { return JSON.parse(body); }
      catch { throw new Error("기업마당 응답 형식 오류"); }
    }
    const delay = 2600 * 2 ** attempt;
    if (status === 429) throw new Error("요청 한도 오류 429");
    if (!scheduled || ![0, 502, 503, 504].includes(status) || attempt >= 2 || Date.now() + delay >= until) {
      throw new Error("기업마당 조회 실패 " + (status || "통신 오류"));
    }
    await pause(delay);
  }
}

export async function* bizinfoPages(key: string, progress?: BizinfoProgress) {
  const url = new URL("https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do");
  url.search = new URLSearchParams({ crtfcKey: key, dataType: "json", searchCnt: "0", pageUnit: String(size) }).toString();
  const until = Date.now() + 70000;
  const prior = progress?.saved?.startsWith(prefix) ? progress.saved.slice(prefix.length).split(",") : [];
  const hashes: string[] = [];
  const seen = new Set<string>();
  let total: number | undefined;
  let interval = 1200;
  for (let page = 1; ; page++) {
    if (page > 1) await pause(interval);
    url.searchParams.set("pageIndex", String(page));
    const start = Date.now();
    const data = await requestPage(url, until, !!progress);
    interval = Math.max(1200, Math.min(6000, Date.now() - start));
    if (data?.reqErr || ![data?.jsonArray, data?.jsonArray?.item, data?.item].some(Array.isArray)) {
      throw new Error("기업마당 공고 목록 확인 실패");
    }
    const items: (BizinfoItem & { totCnt?: string | number })[] = extractBizinfoItems(data);
    const count = items[0]?.totCnt ?? data.totCnt;
    // 전체 건수 없이 잘린 목록은 완료로 인정하지 않는다.
    const expected = !progress && count == null && items.length > 0 && items.length < size && page === 1
      ? items.length : Number(count);
    if (!Number.isSafeInteger(expected) || expected < 1 || (total !== undefined && total !== expected)) {
      throw new Error("기업마당 전체 건수 확인 실패");
    }
    total = expected;
    if (items.length !== Math.min(size, total - seen.size)) throw new Error("기업마당 쪽별 건수 불일치");
    for (const item of items) {
      const id = item.pblancId || item.seq;
      if (!id || !(item.pblancNm || item.title) || seen.has(id) ||
          (item.totCnt != null && Number(item.totCnt) !== total)) throw new Error("기업마당 공고 누락 또는 중복");
      seen.add(id);
    }
    // 새 공고로 쪽 순서가 바뀌면 이전 쪽 번호만 믿고 건너뛰지 않는다.
    const hash = createHash("sha256").update(JSON.stringify(items, (field, value) =>
      field === "inqireCo" ? undefined : value)).digest("hex");
    hashes.push(hash);
    if (prior[page - 1] !== hash) yield items;
    if (seen.size === total) return;
    if (prior[page - 1] !== hash) await progress?.commit(prefix + hashes.join(","));
  }
}
