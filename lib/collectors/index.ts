// ============================================================
// 컬렉터 공통 인프라
// ============================================================
// 모든 정책 수집 컬렉터는 Collector 인터페이스를 구현한다.
// runCollectors() 가 레지스트리를 순회하며 실행·로깅·upsert 를 담당.
// ============================================================

import { localReview } from "./local-welfare-review";
import type { BizinfoProgress } from "./bizinfo-pages";
import { noticeGuard } from "./notice-guard";
import { reviewedFields } from "./reviewed-fields";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanDescription, stripHtmlTags } from "@/lib/utils";
import { sanitizeApplyUrl } from "@/lib/utils/apply-url";

// 수집한 정책 1건 — 컬렉터가 리턴하는 표준 포맷
export type CollectedItem = {
  // 식별
  sourceCode: string;        // 'gov24'|'bizinfo'|'bokjiro'|'sbiz24'|'nhis' 등 (source_fetch_log 키)
  sourceId: string;          // 원본 ID — 같은 소스 내에서 unique (예: 보조금24 servId)

  // 분류 테이블 (welfare vs loan)
  // 'welfare' — 복지·수혜성 정책 (welfare_programs)
  // 'loan' — 대출·금융상품 (loan_programs)
  table: "welfare" | "loan";

  // 본문
  title: string;
  category?: string;         // 기존 category 컬럼 (NOT NULL 이므로 기본값 필요)
  target?: string | null;
  description?: string | null;
  eligibility?: string | null;
  benefits?: string | null;
  applyMethod?: string | null;
  applyUrl?: string | null;
  applyStart?: string | null; // "YYYY-MM-DD"
  applyEnd?: string | null;

  // 소스 정보
  source: string;             // 소관기관명 (화면 표시용)
  sourceUrl?: string | null;
  region?: string | null;     // 광역시도 (기존 region 컬럼 호환용)
  publishedAt?: string | null; // 원본 등록일 — 최신성 정렬의 핵심

  // 대출 전용 (table='loan' 일 때만)
  loanAmount?: string | null;
  interestRate?: string | null;
  repaymentPeriod?: string | null;

  // 표준 태그 (택소노미 기준) — 컬렉터가 최대한 채워서 넘기면 enrich 부담 ↓
  regionTags?: string[];
  ageTags?: string[];
  occupationTags?: string[];
  benefitTags?: string[];
  householdTags?: string[];

  // 원본 응답 (JSON 직렬화 가능해야 함)
  rawPayload?: unknown;
};

// 컬렉터 실행 결과
export type CollectorResult = {
  sourceCode: string;
  collected: number;          // 새로 추가·갱신된 건수
  skipped: number;            // 옛 연도 등으로 스킵
  errors: number;
  error?: string;             // 전체 실패 시
  elapsedMs: number;
};

// 컬렉터 인터페이스
export type Collector = {
  sourceCode: string;         // 'gov24', 'bizinfo' 등 (unique key)
  label: string;              // 운영 로그용 한국어 라벨 (예: "보조금24")
  enabled: () => boolean;     // 환경변수 확인 등 — false 면 스킵
  fetch: (opts: {
    lastFetchedAt: Date | null;
    bizinfoProgress?: BizinfoProgress;
  }) => AsyncGenerator<CollectedItem, void, unknown>;
};

// ============================================================
// 외부 API fetch helper — AbortController + timeout + 429 자동 throw
// ============================================================
// data.go.kr 등 외부 API 가 응답 안 줄 때 함수가 무한히 stuck 되는 걸 방지.
// 기본 20초. HTTP 429 (quota 초과) 는 자동 throw 해서 상위에서 잡음 →
// runOneCollector 가 result.error 세팅 → 운영자 알림.
// 포털 오류 본문에는 인증키와 요청 주소가 섞일 수 있어 숫자와 쪽수만 기록한다.
export async function portalPage(url: string, page: number, headers?: Record<string, string>, deadline?: number) {
  const response = await fetchWithTimeout(url, { headers, deadline, retryGateway: deadline !== undefined,
    timeoutMs: deadline === undefined ? undefined : 35000 }).catch(error => {
    if (error instanceof Error && error.message === "요청 한도 오류 429") throw error;
    throw new Error(`공공데이터 연결 실패 ${page}쪽`);
  });
  const problem = (detail: string) => new Error(`공공데이터 응답 오류 ${response.status} (${page}쪽, ${detail})`);
  const text = await response.text().catch(() => { throw problem("읽기 실패"); });
  const code = text.match(/<(?:returnReasonCode|resultCode)>\s*(\d{1,4})\s*</)?.[1];
  if (!response.ok || (code && !/^0+$/.test(code)) || /<errMsg>|SERVICE_KEY|^Unauthorized/i.test(text)) {
    throw problem(code ? "포털 코드 " + code : "요청 거부");
  }
  return {
    xml(tag = "item") {
      if (!text.includes("<" + tag + ">") && !/<(?:totalCount|currentCount)>\s*0\s*<\//.test(text))
        throw problem("목록 형식");
      return text;
    },
    json<T>() {
      let data;
      try { data = JSON.parse(text); } catch { throw problem("자료 형식"); }
      const body = data?.response?.body;
      const result = data?.response?.header?.resultCode;
      if (result != null && !/^0+$/.test(String(result))) throw problem("기관 오류");
      const item = body?.items?.item;
      const valid = (row: unknown) => row !== null && typeof row === "object" && !Array.isArray(row);
      const rows = data?.data ?? item;
      if (Array.isArray(rows) ? !rows.every(valid) : !valid(rows) && !(rows == null && String(body?.totalCount) === "0"))
        throw problem("목록 누락");
      return data as T;
    },
  };
}

export async function fetchWithTimeout(
  url: string,
  opts?: {
    timeoutMs?: number;
    headers?: Record<string, string>;
    retries?: number;
    retryDelayMs?: number;
    retryGateway?: boolean;
    deadline?: number;
  },
): Promise<Response> {
  const timeoutMs = opts?.timeoutMs ?? 20000;
  // 1회 재시도 기본 — Node.js native fetch 의 일시적 "fetch failed"
  // (TCP reset / TLS handshake 실패 등) 흡수. 두 번째도 실패하면 throw.
  const maxRetries = opts?.retries ?? 1;
  const retryDelayMs = opts?.retryDelayMs ?? 300;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const ctrl = new AbortController();
    const remaining = opts?.deadline === undefined ? Infinity : opts.deadline - Date.now();
    if (remaining <= 0) throw new Error("전체 조회 시간 초과");
    const t = setTimeout(() => ctrl.abort(), Math.min(timeoutMs, remaining));
    try {
      const res = await fetch(url, {
        // 응답 본문을 읽는 중에도 전체 제한을 유지한다.
        signal: opts?.deadline === undefined ? ctrl.signal
          : AbortSignal.any([ctrl.signal, AbortSignal.timeout(remaining)]),
        cache: "no-store",
        ...(opts?.headers ? { headers: opts.headers } : {}),
      });
      if (res.status === 429) throw new Error("요청 한도 오류 429");
      if (opts?.retryGateway && [502, 504].includes(res.status) && attempt < maxRetries) {
        // 포털이 제공기관 시간 초과를 확정하면 원래 응답을 넘겨 실패 근거를 보존한다.
        if (res.status === 504 && /<(?:returnReasonCode|resultCode)>\s*05\s*</.test(await res.clone().text())) return res;
        await res.body?.cancel();
        throw new Error("제공기관 일시 장애");
      }
      return res;
    } catch (err) {
      if (err instanceof Error && err.message === "요청 한도 오류 429") throw err;
      lastErr = err;
      // 재시도 전 짧은 대기 — 외부 서버 회복 시간 부여 (기본 300ms × attempt)
      if (opts?.deadline !== undefined && Date.now() + retryDelayMs * (attempt + 1) >= opts.deadline) throw err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
      }
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr;
}

// ============================================================
// 공통 실행 루프
// ============================================================

type SupabaseAdmin = SupabaseClient;

// 컬렉터 1개 실행 + DB 저장. 제네레이터에서 아이템을 받아 upsert.
export async function runOneCollector(
  supabase: SupabaseAdmin,
  collector: Collector,
): Promise<CollectorResult> {
  const startedAt = Date.now();
  const result: CollectorResult = {
    sourceCode: collector.sourceCode,
    collected: 0,
    skipped: 0,
    errors: 0,
    elapsedMs: 0,
  };

  if (!collector.enabled()) {
    result.error = "disabled (env var 누락)";
    result.elapsedMs = Date.now() - startedAt;
    return result;
  }

  // 마지막 수집 시각 조회 (증분 수집)
  const isBizinfo = collector.sourceCode === "bizinfo";
  const { data: logRow, error: logError } = await supabase
    .from("source_fetch_log")
    .select("last_fetched_at,last_source_id")
    .eq("source_code", collector.sourceCode)
    .maybeSingle();
  if (isBizinfo && logError) return { ...result, error: "기업마당 진행 기록 조회 실패" };
  const isPolicyFund = collector.sourceCode === "semas-policy-fund";
  if (isPolicyFund && logError) return { ...result, error: "정책자금 진행 기록 조회 실패" };
  let marker = isBizinfo ? logRow?.last_source_id ?? null : null;
  const lastFetchedAt = logRow?.last_fetched_at
    ? new Date(logRow.last_fetched_at)
    : null;

  let latestPublishedAt: string | null = null;
  let lastSourceId: string | null = null;

  // ─────────────────────────────────────────────────────────────
  // 배치 업서트
  // ─────────────────────────────────────────────────────────────
  // 이전엔 yield 마다 await upsertItem (RPC 1회). 신규 3개 source
  // (local-welfare/fsc/kinfa) 는 첫 수집 시 100~수천 건 INSERT 가
  // 있어 Vercel Hobby 60초 한도를 넘겼음.
  // FLUSH_SIZE=200 — debug streaming (a686ed2) 측정 결과 50 으로는
  // RPC 91회로 60초 초과. 200 으로 RPC ~8회 → 60초 안에 충분.
  const protection = reviewedFields(supabase, collector.sourceCode, toRow);
  const reviewer = collector.sourceCode === "local-welfare" ? localReview(supabase) : protection;
  const FLUSH_SIZE = 200;
  const buffer: CollectedItem[] = [];
  const guard = noticeGuard(supabase, collector.sourceCode);

  async function flush() {
    if (buffer.length === 0) return;
    if (guard) {
      const pending = buffer.splice(0);
      const ready = await guard(pending);
      result.skipped += pending.length - ready.length;
      buffer.push(...ready);
      if (!buffer.length) return;
    }
    if (reviewer) {
      const pending = buffer.splice(0);
      const ready = await reviewer.review(pending).catch(error => {
        if (!protection) throw error;
        result.skipped += pending.length;
        throw new Error("기존 자료 조회 실패 또는 검수 오류");
      });
      result.skipped += pending.length - ready.length;
      buffer.push(...ready);
      if (!buffer.length) return;
    }
    try {
      await upsertItems(supabase, buffer, collector.sourceCode === "employment");
      result.collected += buffer.length;
    } catch (err) {
      // 일시 네트워크 에러 등 대응 — 개별 재시도 (010·011 마이그레이션 후엔
      // constraint 매칭 실패 가능성 없음)
      console.error(
        `[collect:${collector.sourceCode}] 배치 ${buffer.length}건 실패, 개별 폴백`,
        err,
      );
      for (const [index, item] of buffer.entries()) {
        // 검수 정보를 다시 읽지 못하면 나머지도 개별 저장하지 않는다.
        if (protection && !await protection.canRetry(item).catch(() => {
          result.skipped += buffer.length - index;
          throw new Error("재시도 전 기존 자료 조회 실패");
        })) {
          result.skipped++;
          continue;
        }
        try {
          await upsertItem(supabase, item, collector.sourceCode === "employment");
          result.collected++;
        } catch (innerErr) {
          result.errors++;
          console.error(
            `[collect:${collector.sourceCode}] upsert 실패`,
            innerErr,
          );
        }
      }
    } finally {
      buffer.length = 0;
    }
  }

  const bizinfoProgress: BizinfoProgress | undefined = isBizinfo ? {
    saved: marker,
    async commit(next) {
      await flush();
      if (result.errors) throw new Error("기업마당 저장 미완료");
      const { error } = await supabase.from("source_fetch_log").upsert({
        source_code: collector.sourceCode, last_fetched_at: logRow?.last_fetched_at ?? null,
        last_source_id: next,
      }, { onConflict: "source_code" });
      if (error) throw new Error("기업마당 진행 기록 저장 실패");
      marker = next;
    },
  } : undefined;
  try {
    for await (const item of collector.fetch({ lastFetchedAt, bizinfoProgress })) {
      buffer.push(item);
      if (item.publishedAt) {
        if (!latestPublishedAt || item.publishedAt > latestPublishedAt) {
          latestPublishedAt = item.publishedAt;
        }
      }
      lastSourceId = item.sourceId;
      if (buffer.length >= FLUSH_SIZE) {
        await flush();
      }
    }
    await flush();
  } catch (err) {
    // 중복 검사가 필요한 목록은 실패한 묶음을 저장하지 않는다.
    result.error = err instanceof Error ? err.message : String(err);
    if (!guard && !protection) await flush();
    else result.skipped += buffer.splice(0).length;
  }

  // 실패 시 이전 성공 기록을 다시 쓰지 않는다. 첫 실행 실패도 성공 시각을 만들지 않는다.
  if (isPolicyFund && (result.error || result.errors)) {
    const failure = { last_error: result.error || "정책자금 공고 저장 실패", updated_at: new Date().toISOString() };
    const logs = supabase.from("source_fetch_log");
    const saved = logRow
      ? await logs.update(failure).eq("source_code", collector.sourceCode)
      : await logs.upsert({ source_code: collector.sourceCode, last_fetched_at: null, ...failure },
        { onConflict: "source_code", ignoreDuplicates: true });
    result.error = saved.error ? failure.last_error + " · 실패 기록 저장 오류" : failure.last_error;
    result.elapsedMs = Date.now() - startedAt;
    return result;
  }

  // 증분 수집은 실패한 구간을 다시 읽는다. 지자체 재시도는 실제 시도 시각이 필요하다.
  const preserveCursor = ["gov24", "smes", "kstartup", "bizinfo", "kinfa"].includes(collector.sourceCode)
    && (result.error || result.errors);
  const logResult = await supabase.from("source_fetch_log").upsert(
    {
      source_code: collector.sourceCode,
      // 기업마당은 첫 쪽을 읽은 뒤 등록된 공고도 다음 실행에서 다시 확인한다.
      last_fetched_at: preserveCursor ? logRow?.last_fetched_at ?? null
        : new Date(isBizinfo ? startedAt : Date.now()).toISOString(),
      last_source_id: isBizinfo && preserveCursor ? marker : lastSourceId,
      last_published_at: latestPublishedAt,
      last_collected_count: result.collected,
      last_error: result.error || reviewer?.report() || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "source_code" }
  );

  if (isBizinfo && logResult?.error) result.error = "기업마당 최종 기록 저장 실패";
  if (isPolicyFund && logResult?.error) result.error = "정책자금 최종 기록 저장 실패";
  result.elapsedMs = Date.now() - startedAt;
  return result;
}

// ============================================================
// 개별 item → DB row 변환
// ============================================================
function toRow(item: CollectedItem): Record<string, unknown> {
  const now = new Date().toISOString();
  // description·eligibility·apply_method 는 원문 HTML 텍스트가 섞여 들어오는
  // 경우가 많아 저장 전에 cleanDescription 으로 엔티티·태그 제거 + 섹션 줄바꿈.
  // cleanDescription 은 idempotent 라 이미 정제된 값에도 안전.
  const cleanedDesc = cleanDescription(item.description);
  const cleanedElig = cleanDescription(item.eligibility);
  const cleanedApply = cleanDescription(item.applyMethod);

  // title 도 entity 디코드 + 태그 제거 + 공백 정리. cleanDescription 은 본문용
  // (▶ 섹션 구분, 줄바꿈 강제) 이라 한 줄 title 에 과해 stripHtmlTags 사용.
  // kinfa·legacy·korea-kr 등에서 &#40; / &amp; / &middot; 가 title 에 노출된 사고 차단.
  const cleanedTitle = stripHtmlTags(item.title).substring(0, 200);

  const base: Record<string, unknown> = {
    title: cleanedTitle,
    category: item.category || (item.table === "loan" ? "대출" : "소득"),
    target: item.target ?? null,
    description: cleanedDesc ? cleanedDesc.substring(0, 2000) : null,
    eligibility: cleanedElig ? cleanedElig.substring(0, 2000) : null,
    apply_method: cleanedApply ? cleanedApply.substring(0, 1000) : null,
    // 깨진 URL (한글/공백 섞임·프로토콜 누락·파싱 실패) 은 저장 단계에서 null 처리.
    // 상세 페이지는 null 이면 '신청 방법 찾기' Google 검색 fallback 으로 자동 전환.
    apply_url: sanitizeApplyUrl(item.applyUrl),
    apply_start: item.applyStart ?? null,
    apply_end: item.applyEnd ?? null,
    source: item.source,
    source_url: item.sourceUrl ?? null,
    source_code: item.sourceCode,
    source_id: item.sourceId,
    published_at: item.publishedAt ?? null,
    fetched_at: now,
    raw_payload: item.rawPayload ?? null,
    region_tags: item.regionTags ?? [],
    age_tags: item.ageTags ?? [],
    occupation_tags: item.occupationTags ?? [],
    benefit_tags: item.benefitTags ?? [],
    household_tags: item.householdTags ?? [],
    updated_at: now,
  };

  if (item.table === "welfare") {
    base.benefits = item.benefits?.substring(0, 1000) ?? null;
    base.region = item.region ?? "전국";
  } else {
    base.loan_amount = item.loanAmount ?? null;
    base.interest_rate = item.interestRate ?? null;
    base.repayment_period = item.repaymentPeriod ?? null;
  }

  // 중기부 목록에 없는 상세 값은 갱신 대상에서 빼서 기존 원문 검수 결과를 보존한다.
  if (item.sourceCode === "mss") {
    for (const field of ["apply_method", "eligibility", "loan_amount", "interest_rate", "repayment_period"]) {
      if (base[field] == null) delete base[field];
    }
  }
  return base;
}

// ============================================================
// 단건 upsert (배치 폴백 시에만 사용)
// ============================================================
// 010 마이그레이션 후 (source_code, source_id) UNIQUE CONSTRAINT 가
// 정식으로 존재하므로 onConflict 매칭 보장. 011 이후 title 단독
// unique 는 사라졌으므로 title 폴백은 오히려 에러 원인이라 제거.
async function upsertItem(supabase: SupabaseAdmin, item: CollectedItem, ignoreDuplicates = false) {
  const table = item.table === "loan" ? "loan_programs" : "welfare_programs";
  const row = toRow(item);

  const { error } = await supabase
    .from(table)
    .upsert(row, { onConflict: "source_code,source_id", ignoreDuplicates });

  if (error) throw error;
}

// ============================================================
// 배치 upsert — 같은 테이블끼리 묶어서 1회 RPC 로 전송
// ============================================================
async function upsertItems(supabase: SupabaseAdmin, items: CollectedItem[], ignoreDuplicates = false) {
  if (items.length === 0) return;

  // welfare / loan 분리
  const welfareRows: Record<string, unknown>[] = [];
  const loanRows: Record<string, unknown>[] = [];
  for (const item of items) {
    const row = toRow(item);
    if (item.table === "loan") loanRows.push(row);
    else welfareRows.push(row);
  }

  if (welfareRows.length > 0) {
    const { error } = await supabase
      .from("welfare_programs")
      .upsert(welfareRows, { onConflict: "source_code,source_id", ignoreDuplicates });
    if (error) throw error;
  }

  if (loanRows.length > 0) {
    const { error } = await supabase
      .from("loan_programs")
      .upsert(loanRows, { onConflict: "source_code,source_id", ignoreDuplicates });
    if (error) throw error;
  }
}

// ============================================================
// 레지스트리 (새 컬렉터는 여기에 등록)
// ============================================================
// 지연 임포트로 순환 의존 회피 + 필요할 때만 로드
export async function getAllCollectors(): Promise<Collector[]> {
  const mods = await Promise.all([
    import("./bokjiro"),
    import("./local-welfare"),
    import("./youth-v2"),
    import("./loans-mss"),
    import("./gov24"),
    import("./bizinfo"),
    import("./kstartup"),
    import("./smes"),
    import("./sbiz24"),
    import("./semas-policy-fund"),
    import("./koreg-haedream"),
    import("./nhis"),
    import("./employment"),
    import("./fsc"),
    import("./kinfa"),
  ]);
  return mods.map((m) => m.default);
}
