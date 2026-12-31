// 중소벤처기업부 목록에 저장한 원문에서 추가 통신 없이 상세 정보를 추출한다.
import type { DetailFetcher, DetailResult, RowIdentity } from "./index";
import { applicationCloseTime } from "@/lib/policy/application-deadline";
import { cleanDescription } from "@/lib/utils";

// mss List API 응답의 한 항목. raw_payload 가 unknown shape JSONB 라 모든
// 필드는 optional + unknown — str() 가 isMeaningful 로 정제 후 string 보장.
export type MssItem = {
  itemId?: unknown;
  title?: unknown;
  viewUrl?: unknown;
  writerPosition?: unknown;
  writerName?: unknown;
  writerPhone?: unknown;
  writerEmail?: unknown;
  dataContents?: unknown;
  fileName?: unknown;
  fileUrl?: unknown;
  applicationStartDate?: unknown;
  applicationEndDate?: unknown;
};

// 무의미한 값 (사용자 화면에 노출하면 노이즈) 필터.
// youthcenter SKIP set + mss 공공기관 공고 보편적 placeholder 추가.
function isMeaningful(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const t = raw.trim();
  if (t.length === 0) return false;
  const SKIP = new Set([
    "-",
    "해당없음",
    "해당 없음",
    "해당사항 없음",
    "제한없음",
    "제한 없음",
    "N",
    "없음",
    "미정",
    "추후공지",
    "추후 공지",
    "별도 공지",
  ]);
  return !SKIP.has(t);
}

function str(raw: unknown): string | null {
  return isMeaningful(raw) ? raw.trim() : null;
}

// 다음 항목의 제목 앞에서 신청 방법과 지원 대상 추출을 멈춘다.
const SECTION_BOUNDARY =
  "(?=\\n\\s*(?:[▶※]|-\\s|문의|접수|신청|지원|관련|자세한|공고|첨부))";

// maxLen 은 공고 자격/방법 설명의 상식적 상한. 이보다 길면 잘못 뽑힌 것으로 간주.
function extractSection(
  body: string,
  headers: string[],
  maxLen: number,
): string | null {
  // 섹션 헤더 후보들을 OR 로 묶음. 공백 허용, 괄호 선택적 (▶ (지원대상) 케이스).
  const headerAlt = headers.map((h) => h.replace(/\s/g, "\\s*")).join("|");
  // ▶ \(? 접두가 있을 수도 없을 수도. 접미 \)? 도 동일.
  // 헤더 뒤 구분자: : 또는 공백. 이후 내용을 lazy 매치로 경계까지.
  const re = new RegExp(
    `(?:▶\\s*)?\\(?\\s*(?:${headerAlt})\\s*\\)?\\s*[:：]\\s*([\\s\\S]*?)${SECTION_BOUNDARY}|` +
      `▶\\s*\\(\\s*(?:${headerAlt})\\s*\\)\\s*([\\s\\S]*?)${SECTION_BOUNDARY}`,
    "m",
  );
  const m = body.match(re);
  if (!m) return null;
  const raw = (m[1] ?? m[2] ?? "").replace(/\s+/g, " ").trim();
  if (raw.length === 0) return null;
  if (raw.length > maxLen) return null;
  return raw;
}

// 자격 요건 — "신청대상" / "지원대상" / "신청 대상" / "지원 대상" 헤더 추출.
// maxLen 500: 정부 공고 대상 설명은 통상 1~3줄. 이상 길면 다른 섹션 침범 의심.
function buildEligibility(payload: MssItem): string | null {
  const body = str(payload.dataContents);
  if (!body) return null;
  return extractSection(body, ["신청대상", "지원대상"], 500);
}

// 수정 공고에서 접수 마감일이 한 번만 확정된 경우에 한해 시각을 보완한다.
export function buildApplyMethod(payload: MssItem): string | null {
  const body = str(payload.dataContents) ?? "";
  const viewUrl = str(payload.viewUrl);
  const method = extractSection(body, ["신청방법"], 300) ??
    (viewUrl ? `자세한 신청 절차는 공고 페이지를 참고하세요.\n${viewUrl}` : null);
  const end = str(payload.applicationEndDate);
  if (!method || !end || /변경\s*전|연장|마감\s*취소|검토|예정/.test(body)) return method;
  if (body.match(/(?:접수|신청)\s*마감/g)?.length !== 1) return method;

  // 사용 기한이나 문의 시간은 제외하고, 명시된 날짜와 시각 전체를 확인한다.
  const match = body.match(
    /(?:^|[ㅇ○▶\n])\s*접수\s*마감일\s*변경\s*[:：]\s*(\d{4}년\s*\d{1,2}월\s*\d{1,2}일)\s*(?:\([월화수목금토일]\))?\s*(\d{1,2}시)\s*까지\s*(?=$|[ㅇ○▶\n])/,
  );
  if (!match) return method;
  const timedMethod = `접수 마감: ${match[1]} ${match[2]}까지.\n${method}`;
  return applicationCloseTime(end, timedMethod) === null ? method : timedMethod;
}

// 담당부서 + 담당자명 + 전화 + 이메일 — 공공기관 공고 통일 양식.
// prod 검증: 4개 모두 약 97~100% 채움률 → contact_info 가 mss row 거의
// 전체에서 의미 있게 채워짐.
function buildContactInfo(p: MssItem): string | null {
  const lines: string[] = [];
  const dept = str(p.writerPosition);
  const name = str(p.writerName);
  const phone = str(p.writerPhone);
  const email = str(p.writerEmail);
  if (dept) lines.push(`담당부서: ${dept}`);
  if (name) lines.push(`담당자: ${name}`);
  if (phone) lines.push(`전화: ${phone}`);
  if (email) lines.push(`이메일: ${email}`);
  return lines.length > 0 ? lines.join("\n") : null;
}

// 공고 본문 + 첨부 자료 안내. dataContents 는 description 컬럼에도 저장
// 되지만 detailed_content 는 사용자 상세 페이지의 풍부한 본문 박스라 첨부
// 링크까지 같이 노출되도록 한 덩어리로 재구성. fileName 과 fileUrl 둘 다
// 있으면 두 줄, 하나만 있으면 한 줄.
function buildDetailedContent(p: MssItem): string | null {
  const sections: string[] = [];
  // dataContents 는 collector 의 parseAllTags 가 amp 정도만 풀고 그대로 보존해서
  // &nbsp; 같은 HTML 엔티티가 남아 있음. cleanDescription 으로 엔티티·여분 공백 정리.
  const body = (() => {
    const raw = str(p.dataContents);
    if (!raw) return null;
    const cleaned = cleanDescription(raw);
    return cleaned.length > 0 ? cleaned : null;
  })();
  const fileName = str(p.fileName);
  const fileUrl = str(p.fileUrl);
  if (body) sections.push(`▸ 공고 내용\n${body}`);
  if (fileName || fileUrl) {
    const fileLine =
      fileName && fileUrl
        ? `${fileName}\n${fileUrl}`
        : (fileName ?? fileUrl ?? "");
    sections.push(`▸ 첨부 자료\n${fileLine}`);
  }
  return sections.length > 0 ? sections.join("\n\n") : null;
}

const fetcher: DetailFetcher = {
  sourceCode: "mss",
  label: "MSS raw_payload 추출",
  // 외부 호출이 없으므로 env 체크 불필요 — 언제나 활성.
  enabled: () => true,

  // mss collector 가 저장한 row + raw_payload 가 object 일 때만 적용.
  // raw_payload NULL row (Phase 1 적용 전 수집 분 또는 PAGE_CAP 4 페이지
  // 밖의 오래된 row) 는 다음 cron 라운드에 upsert 로 자동 채워질 때까지
  // skipped.
  applies: (row: RowIdentity) => {
    if (row.source_code !== "mss") return false;
    if (!row.source_id) return false;
    if (!row.raw_payload || typeof row.raw_payload !== "object") return false;
    return true;
  },

  async fetchDetail(row: RowIdentity): Promise<DetailResult | null> {
    const payload = row.raw_payload as MssItem | null;
    if (!payload) return null;

    const eligibility = buildEligibility(payload);
    const applyMethod = buildApplyMethod(payload);
    const contact = buildContactInfo(payload);
    const detailed = buildDetailedContent(payload);

    // 추출 가능한 값이 하나도 없으면 null — enrich route 가 skipped 로 기록
    if (!eligibility && !applyMethod && !contact && !detailed) return null;

    return {
      eligibility,
      apply_method: applyMethod,
      contact_info: contact,
      detailed_content: detailed,
    };
  },
};

export default fetcher;
