import { describe, expect, it } from "vitest";
import {
  buildApplyActionModel,
  buildOriginalBody,
  extractContactPhone,
  loanConsultation,
  extractLegalBasis,
  type ApplyActionInput,
} from "@/lib/policy/apply-action-model";
import { buildDetailMatchFilters } from "@/lib/policy/detail-match";
import { isUserEventType, POLICY_DETAIL_EVENT_TYPES } from "@/lib/analytics/policy-events";

describe("금융상품 신청 안내의 상담 전화", () => {
  it.each([
    ["14개 취급은행", "서민금융콜센터 1397에서 확인", "1397"],
    ["서민금융진흥원", "서민금융콜센터 1397로 문의", "1397"],
    ["광주신용보증재단", "광주신용보증재단 홈페이지에서 예약 후 재단(062-950-0011)에 문의", "0629500011"],
    ["전북신용보증재단", "전북신용보증재단 지점(1588-3833)에 문의", "15883833"],
    ["부산신용보증재단", "2025년 협약 자료입니다. 부산신용보증재단(051-860-6600)에 문의", "0518606600"],
    ["부산신용보증재단", "부산신용보증재단(051-860-6600)에 문의", "0518606600"],
  ])("%s의 확인된 번호만 연결한다", (source, applyMethod, digits) => {
    expect(loanConsultation({ ...base, source, applyMethod, contactInfo: null })?.tel).toBe("tel:" + digits);
  });
  it.each(["한도 1397만원", "서민금융콜센터 13970", "서민금융콜센터 1397-1234",
    "서민금융콜센터 1397에서 확인 또는 1332로 문의",
    "서민금융콜센터 1397에서 확인 또는 02-123-4567로 문의",
    "서민금융콜센터 1397 또는 02-123-4567", "부산신용보증재단(051-860-6600)에 문의"])(
    "불명확한 설명은 연결하지 않는다 %s", applyMethod => {
      expect(loanConsultation({ ...base, source: "서민금융진흥원", applyMethod, contactInfo: null })).toBeNull();
    });
});

const base: ApplyActionInput = {
  title: "장수축하금 (인천광역시 계양구)",
  target: "노년·어르신",
  region: "인천광역시",
  district: "계양구",
  source: "인천광역시",
  sourceUrl: "https://www.incheon.go.kr/notice/123",
  updatedAt: "2026-04-22T01:00:00.000Z",
  eligibility: "계양구 1년 이상 거주 100세 어르신",
  benefits: "1인 100만원 (1회)",
  loanAmount: null,
  interestRate: null,
  applyMethod: "주소지 관할 동 행정복지센터에 방문\n어르신이 거동이 어려우면 방문 접수 요청 가능",
  applyUrl: null,
  applyStart: null,
  applyEnd: null,
  contactInfo: "계양구청 노인장애인과 032-450-5388",
  description: "「계양구 장수축하금 지급 조례」에 따라 지급합니다.",
  detailedContent: null,
  selectionCriteria: null,
  requiredDocuments: null,
  repaymentPeriod: null,
  dday: null,
  isClosed: false,
};

describe("신청 실행 카드 상태", () => {
  it.each(["직접 지원(별도 신청사항 없음)", "별도 신청 없이 직접 지원합니다.", "별도 신청 없음 (방문 신청 불필요)"])(
    "별도 신청이 없으면 문의처를 신청 단계로 만들지 않는다 %s", applyMethod => {
      const model = buildApplyActionModel({ ...base, applyMethod });
      expect(model.route).toBe("direct");
      expect(model.summary.how).toBe(applyMethod);
      expect(model.steps).toEqual([{ text: applyMethod }]);
      expect(model.secondary).toMatchObject({ type: "phone", tel: "tel:0324505388" });
      expect(model.primary.type).toBe("alimtalk");
    });
  it.each([null, "전화 문의", "전화 접수 불가", "신청 방법은 복지로에 별도로 기재되어 있지 않습니다."])(
    "문의처만으로 전화 접수를 추정하지 않는다 %s", applyMethod => {
      const model = buildApplyActionModel({ ...base, applyMethod });
      expect(model.route).not.toBe("phone");
      expect(model.steps.some(step => step.href?.startsWith("tel:"))).toBe(false);
    });
  it("별도 신청 없는 사업의 선정 조건과 부가 안내도 보존한다", () => {
    const applyMethod = "별도 신청 없이 학교에서 대상자를 확인하고 체육복을 구매해 지급합니다.\n배부 일정은 학교에 문의하세요.";
    const model = buildApplyActionModel({ ...base, applyMethod });
    expect(model.route).toBe("direct");
    expect(model.steps[0].text).toContain("배부 일정");
  });
  it("일부 대상만 신청이 면제되면 전체 지원으로 판단하지 않는다", () => {
    const applyMethod = "별도 신청 없이 기존 대상자를 지원합니다. 신규 대상자는 방문 신청";
    expect(buildApplyActionModel({ ...base, applyMethod }).route).toBe("visit");
  });
  it.each(["신청 주체와 절차: 군산시는 별도 신청 없이 대상 가정의 관람료를 면제합니다.",
    "격려품은 별도 신청 없이 대상자에게 직접 지원합니다."])("기관명이 먼저 있어도 별도 신청 여부를 판별한다 %s", applyMethod => {
    expect(buildApplyActionModel({ ...base, applyMethod }).route).toBe("direct");
  });
  it.each(["별도 신청 없이 지원받을 수 없습니다.", "신입생은 별도 신청 없이 지급합니다.\n전입생은 학교에 신청합니다."])(
    "부정문이나 대상별 예외가 있으면 일괄 면제로 안내하지 않는다 %s", applyMethod => {
      const model = buildApplyActionModel({ ...base, applyMethod });
      expect(model.route).not.toBe("direct");
      expect(model.steps.map(step => step.text).join("\n")).toContain(applyMethod);
    });
  it("전화 접수는 원문을 먼저 표시하고 문의 전화와 구분한다", () => {
    const model = buildApplyActionModel({ ...base, applyMethod: "전화 접수 02-123-4567" });
    expect(model.route).toBe("phone");
    expect(model.steps[0]).toEqual({ text: "전화 접수 02-123-4567" });
    expect(model.secondary).toMatchObject({ type: "phone", tel: "tel:0324505388" });
  });
  it("방문 신청은 요약 4줄, 전화 링크, 알림톡 버튼을 만든다", () => {
    const model = buildApplyActionModel(base);

    expect(model.chips).toEqual(["노년·어르신", "인천광역시 계양구"]);
    expect(model.sourceLine).toContain("출처: 인천광역시");
    expect(model.sourceLine).toContain("자료 갱신");
    expect(model.summary.who).toBe("계양구 1년 이상 거주 100세 어르신");
    expect(model.summary.amount).toBe("1인 100만원 (1회)");
    expect(model.summary.when).toEqual({ text: "신청 기간 미확인 · 담당 기관에 문의하세요", urgent: false });
    expect(model.summary.when.text).not.toContain("확인 필요");
    expect(model.route).toBe("visit");
    expect(model.steps.map((step) => step.text)).toEqual([
      "주소지 관할 동 행정복지센터에 방문",
      "어르신이 거동이 어려우면 방문 접수 요청 가능",
    ]);
    expect(model.phone?.tel).toBe("tel:0324505388");
    expect(model.phone?.display).toContain("032-450-5388");
    expect(model.legalBasis).toBe("계양구 장수축하금 지급 조례");
    expect(model.audience).toBe("parent");
    expect(model.primary).toEqual({ type: "alimtalk", label: "신청 방법 알림톡 받기" });
    expect(model.secondary?.type).toBe("phone");
  });
  it("온라인 직링크는 공식 사이트 신청이 주 버튼이다", () => {
    const model = buildApplyActionModel({
      ...base,
      target: "청년",
      eligibility: "인천 거주 청년",
      applyMethod: "온라인으로 신청합니다.",
      applyUrl: "https://www.bokjiro.go.kr/ssis-tbu/apply/123",
      applyEnd: "2026-12-31",
      dday: 40,
      contactInfo: null,
    });

    expect(model.route).toBe("online");
    expect(model.audience).toBe("self");
    expect(model.primary).toMatchObject({
      type: "apply",
      label: "공식 사이트에서 신청하기",
      href: "https://www.bokjiro.go.kr/ssis-tbu/apply/123",
    });
    expect(model.secondary).toMatchObject({ type: "source", label: "출처 보기" });
    expect(model.contactAction?.type).toBe("source");
    expect(model.phone).toBeNull();
  });
  it("D-7 이하면 언제 줄을 D-n 으로 표시한다", () => {
    const model = buildApplyActionModel({
      ...base,
      applyEnd: "2026-11-05",
      dday: 7,
    });
    expect(model.summary.when).toEqual({ text: "D-7", urgent: true });
  });
  it("신청 기간을 모르면 상시 접수로 안내하지 않는다", () => {
    const model = buildApplyActionModel({
      ...base,
      applyStart: null,
      applyEnd: null,
      dday: null,
    });
    expect(model.summary.when.text).toBe("신청 기간 미확인 · 담당 기관에 문의하세요");
    expect(JSON.stringify(model)).not.toContain("확인 필요");
    expect(JSON.stringify(model)).not.toContain("검수 전");
  });
  it.each([
    ["https://www.keepioo.com", "금융위 자료 보기"],
    ["https://www.keepioo.com.example.org", "공식 공고 보기"],
  ])("출처 주소의 실제 사이트를 구분한다 %s", (origin, label) => {
    const sourceUrl = origin + "/loan/798807f9-53b7-4852-ad64-a951399740ea/source";
    const model = buildApplyActionModel({ ...base, sourceUrl, isClosed: true });
    expect(model.primary).toEqual({ type: "source", href: sourceUrl, label });
  });
  it("마감된 공고는 신청 링크 대신 공식 공고를 연다", () => {
    const model = buildApplyActionModel({
      ...base,
      applyUrl: "https://www.bokjiro.go.kr/ssis-tbu/apply/123",
      applyMethod: "온라인으로 신청합니다.",
      applyEnd: "2026-01-01",
      isClosed: true,
      dday: null,
    });
    expect(model.summary.when.text).toContain("마감됨");
    expect(model.summary.when.urgent).toBe(true);
    expect(model.primary.type).toBe("source");
    expect(model.primary.type === "source" ? model.primary.label : "").toBe("공식 공고 보기");
  });
  it("금액과 근거가 없으면 만들지 않는다", () => {
    const model = buildApplyActionModel({
      ...base,
      benefits: null,
      loanAmount: null,
      interestRate: null,
      description: "대상자에게 지원합니다.",
      title: "생활 지원",
    });
    expect(model.summary.amount).toBe("공식 공고의 지원 내용");
    expect(model.summary.amount).not.toMatch(/\d/);
    expect(model.legalBasis).toBeNull();
  });
  it("대출 한도와 금리는 있는 값만 잇는다", () => {
    const model = buildApplyActionModel({
      ...base,
      benefits: null,
      loanAmount: "최대 5천만원",
      interestRate: "2%",
    });
    expect(model.summary.amount).toBe("최대 5천만원 · 금리 2%");
  });
  it("대전 햇살론 한도가 요약과 같아도 같은 문단의 자격과 보증료를 보존한다", () => {
    const amount = "동일기업당 운영자금 2,000만원 이내 · 창업자금 2,000만원 이내";
    const paragraph = "개인신용평점 744점 이하\n" + amount + "\n보증료율 연 1.0% 고정";
    expect(buildOriginalBody([paragraph, paragraph, amount], [amount])).toBe(paragraph);
    expect(buildOriginalBody([amount], ["지원 한도 " + amount])).toBe("");
  });

  it("은행동행론은 상담처를 먼저 보여주고 금리 확인 안내도 남긴다", () => {
    const warning = "금리 유형은 신용회복위원회에 확인하세요.";
    const contact = "신용회복위원회 (문의: 채무상담 대표번호 1375, 사이버상담부 상담(cyber.ccrs.or.kr))";
    const input = { ...base, title: "은행동행론 (신용회복위원회)", source: "신용회복위원회", contactInfo: null };
    const model = buildApplyActionModel({ ...input, applyMethod: warning + "\n" + contact });
    expect(model.summary.how).toBe(contact);
    expect(model.steps.map(step => step.text)).toEqual([contact, warning]);
    for (const applyMethod of [warning, warning + "\n추가 안내", warning + "\n" + contact + "\n추가 조건"]) {
      expect(buildApplyActionModel({ ...input, applyMethod }).summary.how).toBe(warning);
    }
    expect(buildApplyActionModel({ ...base, applyMethod: warning + "\n" + contact }).summary.how).toBe(warning);
  });

  it("신청 절차가 전부 표시된 문단만 빼고 별도 조건은 보존한다", () => {
    const steps = ["사업장 소재지 관할 지점에서 보증 상담을 받으세요.", "접수처 확인"];
    const paragraph = steps.join("\n");
    expect(buildOriginalBody([paragraph], steps)).toBe("");
    const extra = paragraph + "\n신용평점 744점 이하";
    expect(buildOriginalBody([extra], steps)).toBe(extra);
  });

  it("요약과 같은 문단은 원문에서 뺀다", () => {
    const body = buildOriginalBody(
      ["계양구 1년 이상 거주 100세 어르신", "지급일은 생일 달 말일이다.", "지급일은 생일 달 말일이다."],
      ["계양구 1년 이상 거주 100세 어르신"],
    );
    expect(body).toBe("지급일은 생일 달 말일이다.");
  });
  it("전화번호가 없으면 null 이다", () => {
    expect(extractContactPhone("이메일 only@example.com", "기관")).toBeNull();
    expect(extractLegalBasis("근거 법령 없음")).toBeNull();
  });
});

describe("상세 매칭 필터와 이벤트 이름", () => {
  it("지역·나이가 있으면 전국·전연령을 함께 센다", () => {
    expect(buildDetailMatchFilters({ region: "인천", ageGroup: "20대" })).toMatchObject({
      ageTags: ["청년", "전연령"],
    });
    expect(buildDetailMatchFilters({ region: "전국", ageGroup: null })).toBeNull();
    expect(buildDetailMatchFilters({ region: null, ageGroup: null })).toBeNull();
  });
  it("신청 행동 이벤트는 정책 id 와 함께 기록할 수 있는 이름이다", () => {
    for (const name of POLICY_DETAIL_EVENT_TYPES) {
      expect(isUserEventType(name)).toBe(true);
    }
    expect(POLICY_DETAIL_EVENT_TYPES).toEqual([
      "program_view",
      "apply_click",
      "apply_call_click",
      "apply_visit_info_view",
      "alimtalk_signup_click",
      "signup_from_detail",
    ]);
  });
});

const bizinfo = "https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_123";
const bokjiro = "https://www.bokjiro.go.kr/ssis-tbu/twataa/wlfareInfo/moveTWAT52011M.do?wlfareInfoId=WLF00000187&wlfareInfoReldBztpCd=02";
describe("신청 방법에 기호나 제목만 남은 공고", () => {
  it.each([
    ["- 신청방법 : 거주지 읍면동사무소 신청 또는 복지로 온라인 신청", "거주지 읍면동사무소 신청 또는 복지로 온라인 신청"],
    ["□ 신청 절차 ○ (시·군·구) 대상자 접수", "(시·군·구) 대상자 접수"],
    ["- 신청기간 : 주소지 관할 주민센터 방문신청 - 구비서류 가. 신청서", "주소지 관할 주민센터 방문신청"],
    ["○ 신청방법 : 10개 군·구청 및 읍.면.동사무소 ① 신청서 제출", "10개 군·구청 및 읍.면.동사무소"],
    ["- 신청방법 : 읍면동에 지원신청 → 수리대상자 확인", "읍면동에 지원신청 → 수리대상자 확인"],
    ["□ 신청 절차\n신청자격: 청년\n접수처: 관할 구청", "관할 구청"],
  ])("기호를 제외하고 실제 안내를 고른다 %s", (applyMethod, expected) => {
    const model = buildApplyActionModel({ ...base, applyUrl: bokjiro, applyMethod });
    expect(model.summary.how).toBe(expected);
    expect(model.steps.some(step => /^[○□-]$/.test(step.text))).toBe(false);
    expect(model.primary.type).toBe("source");
    expect(model.originalBody + model.steps.map(s => s.text).join(" ")).toContain(expected);
  });

  it.each(["신청", "○ 신청방법 : -", "□ 신청방법 : 신청", "○ 신청자격 : 직불금 수령자 ○ 신청기간 : 25. 7 14. ~ 8. 14 ○ 신청장소 : 읍면사무소",
    "□ 신청방법: 온라인 신청\n접수기간: 2025. 1. 1. ~ 1. 31.", "□ 제출서류\n신분증"])(
    "방법이 없거나 기간이 불명확하면 원문과 기관 확인 안내를 구분한다 %s", applyMethod => {
      const model = buildApplyActionModel({ ...base, applyMethod, applyUrl: bokjiro });
      expect(model.summary.how).toContain("담당 기관");
      expect(model.steps.map(step => step.text)).toEqual([model.summary.how]);
      if (applyMethod.includes("25.")) expect(model.originalBody).toContain("25.");
    });
  it("방문 안내를 신청기간으로 잘못 표시하지 않고 구비서류도 남긴다", () => {
    const applyMethod = "- 신청기간 : 주소지 관할 주민센터 방문신청 - 구비서류 가. 신청서";
    const model = buildApplyActionModel({ ...base, applyUrl: bokjiro, applyMethod });
    expect(model.steps[0].text).toBe("주소지 관할 주민센터 방문신청");
    expect(model.originalBody).toContain("구비서류 가. 신청서");
  });
});

const methods = ["직접 지원(별도 신청사항 없음)", "전화 접수", "이메일 접수", "팩스 접수", "우편 제출", "방문, 이메일, 팩스 접수", "온라인·방문 접수", "온라인 접수", null];
it.each([bizinfo, bokjiro].flatMap(href => methods.map(applyMethod => ({ href, applyMethod }))))(
  "안내 주소를 접수처로 표시하지 않는다 $href $applyMethod", ({ href, applyMethod }) => {
    const model = buildApplyActionModel({...base, applyMethod, applyUrl:href, sourceUrl:href});
    expect(model.primary).toMatchObject({type:"source", href});
    expect(model.summary.how).toBe(applyMethod ?? "공식 공고에서 신청 방법 확인");
    expect(model.steps.map(s=>s.text).join(" ")).not.toMatch(/공식 사이트에서 신청하기|가까운 .*방문/);
  });
it.each([bizinfo, bokjiro])("공고 끝의 팩스 유의사항과 별도 온라인 신청 주소는 보존한다 %s", sourceUrl => {
  const applyMethod = "팩스 접수\n신청서\n동의서\n사업자등록증\n팩스 후 반드시 전화";
  const notice = buildApplyActionModel({...base, sourceUrl, applyUrl:sourceUrl, applyMethod});
  expect(notice.steps.map(step=>step.text).join(" ")).toContain("팩스 후 반드시 전화");
  const applyUrl = "https://www.gov.kr/apply/123";
  expect(buildApplyActionModel({...base, sourceUrl, applyUrl, applyMethod:"온라인 접수"}).primary).toMatchObject({type:"apply",href:applyUrl});
});
it.each([null, "공단 직접대출입니다.", "새마을금고 영업점에 취급 여부를 확인하세요.", "내방 접수"])(
  "원문에 없는 기관 방문을 추가하지 않는다 %s", applyMethod => {
    const model = buildApplyActionModel({ ...base, applyMethod, applyUrl: null, contactInfo: null });
    expect([model.summary.how, ...model.steps.map(step => step.text)].join(" ")).not.toContain("가까운");
    expect(model.route).toBe(applyMethod === "내방 접수" ? "visit" : "notice");
    if (applyMethod) expect(model.steps[0].text).toBe(applyMethod);
  });

describe("번호와 항목명이 이어진 방문 신청", () => {
  it("접수처, 서류, 지급 방식을 분리하고 서류의 숫자를 보존한다", () => {
    const applyMethod = "방문 신청 절차: 1. 신청방법 : 읍.면사무소 및 군청 2. 신청서류 - 통장 사본 1부, 2026. 12. 1. 증명서 3.. 지급방법 : 신청계좌에 직접 입금";
    const model = buildApplyActionModel({ ...base, applyMethod });
    expect(model.summary.how).toBe("읍.면사무소 및 군청 방문 신청");
    expect(model.steps.map(s => s.text)).toEqual([
      model.summary.how, "신청서류: 통장 사본 1부, 2026. 12. 1. 증명서", "지급방법: 신청계좌에 직접 입금",
    ]);
  });
  it("항목이 불분명하면 방문 접수처를 추측하지 않는다", () => {
    const applyMethod = "신청방법: 온라인 신청 2. 신청서류 - 통장 사본";
    const model = buildApplyActionModel({ ...base, applyMethod });
    expect(model.summary.how).not.toContain("방문");
    expect(model.steps.map(s => s.text).join(" ")).toContain("통장 사본");
  });
});
