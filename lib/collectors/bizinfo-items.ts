import { cleanDescription } from "@/lib/utils";

// 원문과 공고번호가 일치할 때만 접수 방법을 사용합니다.
export function noticeMethod(raw: unknown, sourceId: string | null): string | null {
  if (!sourceId || !raw || typeof raw !== "object") return null;
  const item = raw as BizinfoItem;
  if (item.pblancId !== sourceId || typeof item.reqstMthPapersCn !== "string") return null;
  const method = cleanDescription(item.reqstMthPapersCn)?.trim();
  return method && method.length <= 1000 ? method : null;
}

// 단위 테스트가 classifyTable 호출 시 mock item 타입으로 사용. 외부 영향 없음.
export type BizinfoItem = {
  title?: string;
  link?: string;
  pblancId?: string;       // 공고 ID (우리 sourceId 로 사용)
  seq?: string;            // 동일하게 공고 ID
  pblancNm?: string;       // 공고명
  jrsdInsttNm?: string;    // 소관기관명
  excInsttNm?: string;     // 수행기관명
  description?: string;
  bsnsSumryCn?: string;    // 사업개요내용
  lcategory?: string;      // 지원분야 대분류
  pldirSportRealmLclasCodeNm?: string;  // 지원분야
  pubDate?: string;        // 등록일
  creatPnttm?: string;
  reqstDt?: string;        // 신청기간
  reqstBeginEndDe?: string;
  reqstMthPapersCn?: string;
  trgetNm?: string;        // 지원대상
  hashTags?: string;       // "2022,금융,충북,대전,중소벤처기업부"
  inqireCo?: string | number;
  pblancUrl?: string;      // 공고 URL
};

export function extractBizinfoItems(parsed: unknown): BizinfoItem[] {
  const p = parsed as {
    jsonArray?: BizinfoItem[] | { item?: BizinfoItem[] };
    item?: BizinfoItem[];
  };
  if (Array.isArray(p.jsonArray)) return p.jsonArray;
  if (Array.isArray(p.jsonArray?.item)) return p.jsonArray.item;
  if (Array.isArray(p.item)) return p.item;
  return [];
}

// pubDate "2022-09-02 15:38:29" → ISO 형식
// 단위 테스트에서 직접 호출하기 위해 export. 컬렉터 내부에서만 쓰여 외부 영향 없음.
export function parsePubDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const m = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

// 기업마당이 시간대를 생략한 등록 시각은 한국 시각이다. 날짜만 주어진 경우 시각을 만들지 않는다.
export function registrationTime(item: BizinfoItem): string | null {
  let day: string | null = null;
  for (const raw of [item.pubDate, item.creatPnttm]) {
    if (typeof raw !== "string") continue;
    const date = parsePubDate(raw);
    if (!date) continue;
    const midnight = new Date(date + "T00:00:00Z");
    if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== date) continue;
    day ??= date;
    const time = raw.trim().match(/^\d{4}-\d{2}-\d{2}[ T]((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?)(Z|[+-]\d{2}:?\d{2})?$/);
    if (!time) continue;
    const instant = new Date(date + "T" + time[1] + (time[2] || "+09:00"));
    if (Number.isFinite(instant.getTime())) return instant.toISOString();
  }
  return day;
}

// 원자료에는 붙여 쓴 날짜와 하이픈이 있는 날짜가 모두 들어옵니다.
export function parsePeriod(raw: string | undefined | null) {
  const empty = { start: null, end: null };
  if (!raw || typeof raw !== "string") return empty;
  const dates = [...raw.matchAll(/(?<!\d)(\d{4})(-?)(\d{2})\2(\d{2})(?!\d)/g)];
  if (!dates.length) return empty;
  const values = dates.map(match => [match[1], match[3], match[4]].join("-"));
  // 달력에 없는 날짜를 다음 달로 자동 이월하지 않습니다.
  for (const value of values) {
    const date = new Date(value + "T00:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return empty;
  }
  const first = values[0];
  if (values.length === 1) {
    const before = raw.slice(0, dates[0].index).trimEnd();
    const after = raw.slice((dates[0].index ?? 0) + dates[0][0].length).trimStart();
    if (/[~～]$/.test(before) || /^(까지|마감)/.test(after)) return { start: null, end: first };
    return { start: first, end: null };
  }
  const last = values[values.length - 1];
  return first <= last ? { start: first, end: last } : empty;
}
