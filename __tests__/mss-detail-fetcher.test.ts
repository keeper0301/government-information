import { describe, it, expect } from "vitest";
import { buildApplyMethod, type MssItem } from "@/lib/detail-fetchers/mss";
import { applicationCloseTime, applicationStatus } from "@/lib/policy/application-deadline";

describe("중기부 수정 공고의 접수 마감", () => {
  const end = "2026-12-31";
  const deadline = "ㅇ 접수 마감일 변경 : 2026년 12월 31일(목) 18시까지";
  const usage = "ㅇ 바우처 사용 기한 변경 : 2027년 2월 26일(금)까지";
  const viewUrl = "https://www.mss.go.kr/site/smba/ex/bbs/View.do?cbIdx=310&bcIdx=1073327";
  const method = (dataContents: string) =>
    buildApplyMethod({ applicationEndDate: end, dataContents, viewUrl });

  it("원문 주소를 유지하고 사용 기한과 무관하게 한국 시각 18시에 접수를 닫는다", () => {
    const result = method(" &lt;주요 변경사항&gt; " + deadline + " " + usage);
    expect(result).toContain(viewUrl);
    const time = applicationCloseTime(end, result);
    const cutoff = Date.parse("2026-12-31T18:00:00+09:00");
    expect(time).toBe(cutoff);
    expect(applicationStatus(end, time, cutoff - 1).isClosed).toBe(false);
    expect(applicationStatus(end, time, cutoff).isClosed).toBe(true);
  });

  it("기존 신청 방법을 유지한다", () => {
    expect(method(deadline + "\n신청방법: 온라인 신청\n▶ 문의처")).toBe(
      "접수 마감: 2026년 12월 31일 18시까지.\n온라인 신청",
    );
  });

  it.each([
    usage, deadline.replace("31일", "30일"), deadline.replace("18시", "25시"),
    deadline + " " + deadline.replace("18시", "17시"), deadline + " 연장 검토",
    deadline + " 변경 예정", "변경 전 " + deadline, deadline + " 마감 취소",
  ])("불확실한 문구는 기존 안내만 유지한다 — %s", (body) => {
    expect(method(body)).toBe(method(""));
  });
});

// ============================================================
// buildApplyMethod — 본문 정규식 + viewUrl fallback
// ============================================================
// Phase 2 핵심: 본문 placeholder 인 경우 viewUrl 로 사용자 진입 경로 보장.
describe("buildApplyMethod", () => {
  // ━━━ 본문 정규식 매칭 (Phase 1 동작) ━━━
  it("본문에 '신청방법' 헤더 → 섹션 추출", () => {
    const payload: MssItem = {
      dataContents:
        "▶ (지원대상) 중소기업\n신청방법 : 온라인 사이트에서 접수 받습니다.\n▶ 문의처: 044-1234-5678",
    };
    const result = buildApplyMethod(payload);
    expect(result).toBe("온라인 사이트에서 접수 받습니다.");
  });

  // ━━━ 본문 placeholder + viewUrl fallback (Phase 2 신규) ━━━
  it("본문 placeholder + viewUrl 있음 → fallback 안내", () => {
    const payload: MssItem = {
      dataContents: "공고합니다.",
      viewUrl: "https://www.mss.go.kr/site/smba/ex/bbs/View.do?cbIdx=310&bcIdx=1057906",
    };
    const result = buildApplyMethod(payload);
    expect(result).toContain("공고 페이지를 참고하세요");
    expect(result).toContain("https://www.mss.go.kr");
  });

  it("본문 헤더 없음 + viewUrl null → null", () => {
    const payload: MssItem = {
      dataContents: "공고합니다.",
      viewUrl: null,
    };
    expect(buildApplyMethod(payload)).toBeNull();
  });

  it("본문 자체 null + viewUrl 있음 → fallback", () => {
    const payload: MssItem = {
      dataContents: null,
      viewUrl: "https://www.mss.go.kr/notice",
    };
    const result = buildApplyMethod(payload);
    expect(result).not.toBeNull();
    expect(result).toContain("공고 페이지를 참고하세요");
  });

  it("빈 payload → null", () => {
    expect(buildApplyMethod({})).toBeNull();
  });

  // ━━━ 우선순위: 본문 매칭이 viewUrl fallback 보다 우선 ━━━
  it("본문 매칭 + viewUrl 둘 다 있으면 본문 매칭 우선", () => {
    const payload: MssItem = {
      dataContents:
        "▶ (지원대상) 청년\n신청방법: 자체 시스템 등록\n▶ 문의처",
      viewUrl: "https://example.com",
    };
    const result = buildApplyMethod(payload);
    expect(result).toBe("자체 시스템 등록");
    expect(result).not.toContain("공고 페이지를 참고하세요");
  });

  // ━━━ viewUrl placeholder("-", "해당없음" 등) → fallback 적용 안 됨 ━━━
  it("viewUrl 가 '-' 같은 placeholder → null", () => {
    const payload: MssItem = {
      dataContents: "공고합니다.",
      viewUrl: "-",
    };
    expect(buildApplyMethod(payload)).toBeNull();
  });
});
