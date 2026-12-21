// ============================================================
// 창업진흥원 K-Startup collector — 정규화 로직 단위 테스트
// ============================================================
// 운영 저장 없이 포털 응답을 모의해 수집 결과를 검증한다.
//
// 검증 대상:
//   1) parseXmlTag — 평범한 텍스트·CDATA·엔티티·중첩 태그·미존재 태그
//   2) fmtDate    — 하이픈·점·연속·null·undefined·형식 깨짐
// ============================================================

import { describe, it, expect, vi, afterEach } from "vitest";
import collector, { parseXmlTag, fmtDate } from "@/lib/collectors/kstartup";

describe("창업지원 공고 수집", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  function simulate(item: string) {
    const request = vi.fn<(url: string) => Promise<Response>>(async () =>
      new Response(`<response><currentCount>1</currentCount><data><item>${item}</item></data></response>`));
    vi.stubGlobal("fetch", request);
    return request;
  }

  it("새 공고번호와 접수 기간을 유지하고 이미 접수가 시작된 공고도 가져온다", async () => {
    const request = simulate(`<pbanc_sn>00123</pbanc_sn><biz_pbanc_nm>창업 지원</biz_pbanc_nm>
      <pbanc_rcpt_bgng_dt>20261201</pbanc_rcpt_bgng_dt><pbanc_rcpt_end_dt>20261231</pbanc_rcpt_end_dt>
      <pbanc_ntrp_nm>창업진흥원</pbanc_ntrp_nm><supt_regin>부산</supt_regin>
      <pbanc_ctnt>제품 개발 지원</pbanc_ctnt><aply_trgt_ctnt>예비창업자</aply_trgt_ctnt>
      <detl_pg_url>https://www.k-startup.go.kr/example?x=1&amp;y=2</detl_pg_url>`);
    const stream = collector.fetch({ lastFetchedAt: new Date("2026-12-20") });
    expect((await stream.next()).value).toMatchObject({
      sourceId: "00123", title: "창업 지원", region: "부산", target: "예비창업자",
      applyStart: "2026-12-01", applyEnd: "2026-12-31", publishedAt: null,
      description: "제품 개발 지원", sourceUrl: "https://www.k-startup.go.kr/example?x=1&y=2",
    });
    expect(new URL(request.mock.calls[0][0]).pathname)
      .toBe("/B552735/kisedKstartupService02/getAnnouncementInformation02");
    expect((await stream.next()).done).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("실제 열 이름 형식에서 모집 중인 건수까지만 읽고 공고 지역을 우선한다", async () => {
    const request = vi.fn<(url: string) => Promise<Response>>(async () => new Response(`<results><currentCount>1</currentCount>
      <data><item><col name="pbanc_sn">180011</col><col name="biz_pbanc_nm">서울 설명회</col>
      <col name="supt_regin">부산</col><col name="pbanc_rcpt_end_dt">20270112</col>
      <col name="support_ctnt">운영비&#xA;월 지원</col>
      <col name="detl_pg_url">https://www.k-startup.go.kr/?x=1&amp;pbancSn=180011</col>
      </item></data><matchCount>1</matchCount><totalCount>30781</totalCount></results>`));
    vi.stubGlobal("fetch", request);
    const stream = collector.fetch({ lastFetchedAt: null });
    expect((await stream.next()).value).toMatchObject({
      sourceId: "180011", regionTags: ["부산"], applyEnd: "2027-01-12",
      benefits: "운영비\n월 지원", sourceUrl: "https://www.k-startup.go.kr/?x=1&pbancSn=180011",
    });
    expect(new URL(request.mock.calls[0][0]).searchParams.get("cond[rcrt_prgs_yn::EQ]")).toBe("Y");
    expect((await stream.next()).done).toBe(true);
  });

  it("기존 번호와 기존 형식의 접수 마감일을 보존한다", async () => {
    simulate("<pbancSn>00123</pbancSn><bizPbancNm>창업 지원</bizPbancNm><pbancRcptEndDt>20261231</pbancRcptEndDt>");
    expect((await collector.fetch({ lastFetchedAt: null }).next()).value)
      .toMatchObject({ sourceId: "00123", applyEnd: "2026-12-31" });
  });

  it("같은 번호가 두 번 오면 누락 가능성을 알리고 두 번째 저장을 막는다", async () => {
    const item = "<item><pbanc_sn>55</pbanc_sn><biz_pbanc_nm>지원</biz_pbanc_nm></item>";
    vi.stubGlobal("fetch", async () => new Response(`<currentCount>2</currentCount>${item}${item}`));
    const stream = collector.fetch({ lastFetchedAt: null });
    await stream.next();
    await expect(stream.next()).rejects.toThrow(/중복/);
  });

  it("모집 중인 공고 수보다 덜 받은 채 종료하지 않는다", async () => {
    vi.stubGlobal("fetch", async () => new Response("<currentCount>0</currentCount><matchCount>2</matchCount>"));
    await expect(collector.fetch({ lastFetchedAt: null }).next()).rejects.toThrow(/건수/);
  });

  it("번호가 없는 새 공고는 제목만으로 저장하지 않고 오류를 알린다", async () => {
    simulate("<biz_pbanc_nm>같은 이름</biz_pbanc_nm>");
    await expect(collector.fetch({ lastFetchedAt: null }).next()).rejects.toThrow(/공고번호/);
  });
});

// ──────────────────────────────────────────────────────────
// parseXmlTag
// ──────────────────────────────────────────────────────────
describe("kstartup parseXmlTag", () => {
  it("일반 태그 → 본문 그대로 추출", () => {
    const block = "<bizPbancNm>2026년 청년창업 지원사업</bizPbancNm>";
    expect(parseXmlTag(block, "bizPbancNm")).toBe("2026년 청년창업 지원사업");
  });

  it("CDATA 래핑된 본문 → CDATA 마커 제거", () => {
    const block = "<pbancCtnt><![CDATA[자금 5,000만원 지원]]></pbancCtnt>";
    expect(parseXmlTag(block, "pbancCtnt")).toBe("자금 5,000만원 지원");
  });

  it("HTML 엔티티 &amp; 는 & 로 복원 (단, &lt;/&gt; 는 잔존 태그 제거 단계가 뒤이어 실행)", () => {
    // 함수 동작 순서: 엔티티 복원 → 잔존 태그 정규식 제거.
    // 따라서 &amp; 는 그대로 & 가 살아남지만, &lt;K&gt; 는 <K> 로 복원된 뒤
    // 곧바로 잔존 태그로 인식되어 사라진다 — 이것이 의도된 동작.
    const block = "<title>R&amp;D 창업</title>";
    expect(parseXmlTag(block, "title")).toBe("R&D 창업");
  });

  it("&lt;tag&gt; 형태의 사용자 입력은 잔존 태그 제거 단계에서 같이 사라짐 (함수 의도 명시)", () => {
    const block = "<title>예시 &lt;K&gt; 창업</title>";
    // &lt;K&gt; → <K> 로 변환된 뒤 <[^>]*> 정규식이 빈 태그로 인식해 제거.
    expect(parseXmlTag(block, "title")).toBe("예시  창업");
  });

  it("본문 안에 잔존 HTML 태그가 있으면 모두 제거", () => {
    const block = "<summary>지원 <b>대상</b>: <span>청년</span> 창업자</summary>";
    expect(parseXmlTag(block, "summary")).toBe("지원 대상: 청년 창업자");
  });

  it("CDATA + 엔티티 + 잔존 태그 혼합 → 모두 정리", () => {
    const block =
      "<desc><![CDATA[<p>홈페이지 https://x.com&amp;y=1 참고</p>]]></desc>";
    expect(parseXmlTag(block, "desc")).toBe("홈페이지 https://x.com&y=1 참고");
  });

  it("앞뒤 공백·줄바꿈 → trim", () => {
    const block = "<region>\n   서울특별시   \n</region>";
    expect(parseXmlTag(block, "region")).toBe("서울특별시");
  });

  it("태그가 존재하지 않으면 null", () => {
    const block = "<title>창업지원</title>";
    expect(parseXmlTag(block, "missing")).toBeNull();
  });

  it("빈 블록 → null", () => {
    expect(parseXmlTag("", "title")).toBeNull();
  });

  it("자기 닫힘(<tag/>) 같은 비정상 입력 → null", () => {
    // <tag/> 는 정규식이 매칭 못하므로 null. 사망하지 않고 graceful 처리.
    expect(parseXmlTag("<title/>", "title")).toBeNull();
  });

  it("같은 태그가 여러 개면 첫번째만 매칭 (non-greedy)", () => {
    const block = "<region>서울</region>중간<region>부산</region>";
    expect(parseXmlTag(block, "region")).toBe("서울");
  });
});

// ──────────────────────────────────────────────────────────
// fmtDate
// ──────────────────────────────────────────────────────────
describe("kstartup fmtDate", () => {
  it("'YYYY-MM-DD' 표준 형식 → 그대로", () => {
    expect(fmtDate("2026-04-29")).toBe("2026-04-29");
  });

  it("'YYYY.MM.DD' 점 구분자 → ISO 변환", () => {
    expect(fmtDate("2026.04.29")).toBe("2026-04-29");
  });

  it("'YYYYMMDD' 연속 8자리 → ISO 변환", () => {
    expect(fmtDate("20260429")).toBe("2026-04-29");
  });

  it("문장 안에 날짜가 묻혀 있어도 추출", () => {
    expect(fmtDate("접수마감 2026-12-31 까지")).toBe("2026-12-31");
  });

  it("null → null (graceful)", () => {
    expect(fmtDate(null)).toBeNull();
  });

  it("빈 문자열 → null", () => {
    expect(fmtDate("")).toBeNull();
  });

  it("연도만 있으면 null (월/일 누락)", () => {
    expect(fmtDate("2026")).toBeNull();
  });

  it("월·일이 깨지면 (3자리 등) null", () => {
    // 정규식은 (\d{4})[-.]?(\d{2})[-.]?(\d{2}) 라 자릿수 정확히 8 필요.
    expect(fmtDate("2026-4-29")).toBeNull();
  });

  it("'미정' 같은 한글 → null", () => {
    expect(fmtDate("미정")).toBeNull();
  });

  it("여러 날짜 섞인 입력 → 첫번째만 사용", () => {
    // 안내문에 날짜 두 개가 있어도 첫번째 매칭만 반환.
    expect(fmtDate("2026-04-29 부터 2026-12-31 까지")).toBe("2026-04-29");
  });
});
