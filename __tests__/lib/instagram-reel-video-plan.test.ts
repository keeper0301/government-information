import { describe, expect, it } from "vitest";
import { buildReelVideoPlan, stripHtml } from "@/lib/instagram/reel-video-plan";

describe("reel-video-plan", () => {
  it("strips html and decodes common entities", () => {
    expect(stripHtml("<p>대상&nbsp;&amp;&nbsp;신청</p><script>x</script>")).toBe("대상 & 신청");
  });

  it("builds a readable split-frame plan from blog post text", () => {
    const plan = buildReelVideoPlan({
      slug: "slug-1",
      title: "2026년 가평군 신혼부부 주거자금 대출이자 지원: 최대 얼마까지 받을 수 있나요?",
      category: "주거",
      meta_description: "신혼부부의 주거비 부담을 덜어주기 위해 대출 이자를 지원하는 제도입니다.",
      content: `
| 지원 대상 | 가평군 거주 일정 요건을 갖춘 신혼부부 |
| 지원 혜택 | 주거자금 대출 이자 현금 지원 |
| 신청 방법 | 방문 신청 |
| 지원 지역 | 경기도 가평군 |

나이 · 지역 조건
가평군에 실제 거주하는 신혼부부를 대상으로 하며 혼인신고일로부터 7년 이내 기준을 적용할 수 있습니다.
소득 · 자격 조건
중위소득 180% 이내 등의 기준이 적용될 수 있고 무주택 요건도 중요한 심사 기준입니다.
신청 기간은 연중 상시 접수하거나 특정 기간에만 접수하는 경우가 있습니다.
`,
    });

    expect(plan.durationSeconds).toBeGreaterThanOrEqual(15);
    expect(plan.durationSeconds).toBeLessThanOrEqual(19);
    expect(plan.slides.length).toBeGreaterThanOrEqual(5);
    expect(plan.slides.length).toBeLessThanOrEqual(7);
    expect(plan.slides[0].kind).toBe("hook");
    expect(plan.slides[0].eyebrow).toContain("주거");
    expect(plan.slides[0].title).toContain("가평군");
    expect(plan.slides[0].title).toContain("신혼부부");
    expect(plan.slides[0].body).toContain("월세·전세 보는 사람에게 공유 · 조건 3개");
    expect(plan.slides[0].body).toContain("조건\n혜택\n방법");
    expect(plan.slides[1]).toMatchObject({ title: "조건", kind: "list" });
    expect(plan.slides[1].body).toContain("대상 — 가평군 거주 일정 요건");
    expect(plan.slides[1].body).toContain("거주 — 가평군 실제 거주 신혼부부");
    expect(plan.slides[1].body).toContain("소득 — 중위소득 180% 이내");
    expect(plan.slides[2]).toMatchObject({ title: "혜택" });
    expect(plan.slides[2].body).toContain("지원 — 주거자금 대출 이자 현금 지원");
    expect(plan.slides[2].body).not.toContain("지원 방식: 현금 지원");
    expect(plan.slides[3]).toMatchObject({ title: "방법", kind: "list" });
    expect(plan.slides[3].body).toContain("접수 — 방문 신청");
    expect(plan.slides[3].body).toContain("기간 — 연중 상시 또는 특정 기간 접수");
    expect(plan.slides.at(-1)?.kind).toBe("outro");
    expect(plan.slides.at(-1)?.label).toBe("저장 · 팔로우");
    expect(plan.slides.at(-1)?.headline).toContain("저장해 두고");
    expect(plan.slides.at(-1)?.sub).toContain("@keepioo_official");
    expect(plan.slides.at(-1)?.body).toContain("댓글 키워드\n주거지원");
  });

  it("keeps labels source-aligned for sparse article facts", () => {
    const plan = buildReelVideoPlan({
      slug: "sparse",
      title: "2026년 서울시 청년 월세 지원",
      category: "주거",
      meta_description: "청년에게 월세를 지원합니다.",
      content: `
| 지원 대상 | 서울시 거주 청년 |
| 지원 혜택 | 월세 지원 |
| 신청 방법 | 온라인 신청 |
| 지원 지역 | 서울시 |
`,
    });

    expect(plan.slides[1].body).toContain("대상 — 서울시 거주 청년");
    expect(plan.slides[1].body).not.toContain("거주 — 지역");
    expect(plan.slides[1].body).not.toContain("소득 — 지역");
    expect(plan.slides[1].body).not.toContain("거주 — 서울시");
    expect(plan.slides[1].body).not.toContain("소득 — 서울시");
    expect(plan.slides[2].body).toBe("지원 — 월세 지원");
    expect(plan.slides[2].body).not.toMatch(/월세 부담 완화 목적|이자 부담 완화|지원 방식: 현금 지원/);
    expect(plan.slides[3].body).toBe("접수 — 온라인 신청");
  });

  it("keeps region-only facts under the region label", () => {
    const plan = buildReelVideoPlan({
      slug: "region-only",
      title: "2026년 부산시 정책 신청 안내",
      category: "정책정보",
      meta_description: null,
      content: `
| 대상 | 정책 신청 대상자 |
| 지역 | 부산시 |
| 혜택 | 상담 지원 |
| 신청 | 방문 신청 |
`,
    });

    expect(plan.slides[1].body).toContain("대상 — 정책 신청 대상자");
    expect(plan.slides[1].body).toContain("지역 — 부산시");
    expect(plan.slides[1].body).not.toContain("거주 — 부산시");
    expect(plan.slides[1].body).not.toContain("소득 — 부산시");
  });

  it("uses audience-specific comment keywords instead of generic search phrases", () => {
    const plan = buildReelVideoPlan({
      slug: "small-business",
      title: "2026년 공주시 위기상권 소상공인 신용보증 지원",
      category: "소상공인",
      meta_description: "소상공인 신용보증 신청 조건과 접수처를 정리했습니다.",
      content: `
| 지원 대상 | 공주시 위기상권 소상공인 |
| 지원 혜택 | 신용보증 지원 |
| 신청 방법 | 공식 접수처 확인 |
`,
    });

    expect(plan.slides[0].body).toContain("사장님이면 저장 · 신청 전 3개");
    expect(plan.slides.at(-1)?.body).toContain("댓글 키워드\n사장님지원");
    expect(plan.slides.at(-1)?.body).not.toContain("댓글 키워드\n사장님 정부지원");
    expect(plan.slides.at(-1)?.sub).toContain("@keepioo_official");
  });

  it("keeps question headings, years, and interpuncts out of reel facts", () => {
    const boeun = buildReelVideoPlan({
      slug: "sv8bkreo",
      title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원",
      category: "소상공인",
      meta_description:
        "2026년 보은군 청년 소상공인에게 월 최대 30만원의 점포 임차료를 지원합니다. 보은군 6개월 이상 거주 만 18~45세 청년 소상공인 중 사업자등록 5년 이내, 세금 300만원 이하 조건입니다.",
      content: `
<p><strong>보은군 청년 소상공인 점포 임차료 지원사업</strong>은 보은군에 거주하며 사업을 운영하는 청년 소상공인의 임차료 부담을 덜어주어 안정적인 자립을 돕는 제도입니다.</p>
<h2>지원 내용은 무엇인가요?</h2>
<table>
<tr><th>지원 대상</th><th>지원 금액</th><th>신청 기간</th><th>신청 방법</th></tr>
<tr><td>보은군 청년 소상공인</td><td>월 최대 30만 원</td><td>2026년 4분기</td><td>온라인 (비즈정보 원스톱 서비스)</td></tr>
</table>
`,
    });
    const boeunText = boeun.slides.map((slide) => `${slide.title}\n${slide.body}\n${slide.hero ?? ""}`).join("\n");
    expect(boeunText).not.toMatch(/무엇인가요|지원 은 무엇인가요/);
    expect(boeunText).not.toMatch(/^년 보은군|기준 — 년 /m);
    expect(boeun.slides[2].body).toMatch(/30만\s*원/);
    expect(boeun.slides[2].hero).toMatch(/30만\s*원/);
    expect(boeun.slides[2].hero).not.toMatch(/300만\s*원/);
    expect(boeun.slides[3].body).toMatch(/접수 — .*(비즈정보|온라인)/);
    expect(boeun.slides[3].body).not.toMatch(/접수 — .*4분기/);

    const gangneung = buildReelVideoPlan({
      slug: "37o84x38",
      title: "2026년 강릉시 어르신 이·미용비 지원: 저소득 65세 이상 혜택",
      category: "노년",
      meta_description: "2026년 강릉시 저소득 어르신은 이·미용권을 반기별 4매, 연 8매 받을 수 있습니다.",
      content: `
<p><strong>강릉시 어르신 이·미용비 지원 사업</strong>은 강릉시가 저소득 취약계층 어르신들의 보건복지 증진을 위해 마련한 제도입니다.</p>
<h2>지원 내용은 무엇인가요?</h2>
<table>
<tr><th>지원 대상</th><th>지원 내용</th><th>신청 시기</th><th>신청 방법</th></tr>
<tr><td>강릉시 만 65세 이상 생계·의료 수급자</td><td>이·미용권 (반기별 4매 / 연 8매)</td><td>상시</td><td>거주지 행정복지센터 방문</td></tr>
</table>
`,
    });
    const gangneungText = gangneung.slides.map((slide) => `${slide.body}\n${slide.hero ?? ""}`).join("\n");
    expect(gangneungText).not.toMatch(/무엇인가요|미용비 지원 사업 은/);
    expect(gangneung.slides[2].body).toMatch(/이·미용권|8매|4매/);
    expect(gangneung.slides[2].hero).toMatch(/연\s*8매|8매/);
    expect(gangneung.slides[0].headline).toContain("어르신");
    expect(gangneung.slides[0].headline).not.toContain("장애인");
    expect(gangneung.slides[3].body).toMatch(/행정복지센터/);

    const yangyang = buildReelVideoPlan({
      slug: "c6lawr8x",
      title: "2026년 양양군 출산장려금: 셋째 출산 시 최대 1,500만원 지원",
      category: "육아·가족",
      meta_description: "셋째 자녀 출산 시 강원 양양군에서 최대 1,500만원의 출산장려금을 지원합니다.",
      content: `
<h2>어떤 지원을 받을 수 있나요?</h2>
<table>
<tr><th>지원 대상</th><th>지원 금액 (2026년 기준)</th><th>신청 방법</th></tr>
<tr><td>양양군 출산 가정</td><td>첫째: 200만 원 (일시금)<br>둘째: 500만 원 (일시금)<br>셋째 이상: 1,500만 원 (일시금)</td><td>읍면사무소 방문 신청</td></tr>
</table>
`,
    });
    const yangyangText = yangyang.slides.map((slide) => `${slide.body}\n${slide.hero ?? ""}`).join("\n");
    expect(yangyangText).not.toMatch(/\(2026년 기준\) 신청 방법|어떤 지원을 받을 수 있나요/);
    expect(yangyang.slides[2].hero).toMatch(/1,?500만\s*원/);
    expect(yangyang.slides[2].body).not.toMatch(/지원 대상 지원 금액/);
    expect(yangyang.slides[3].body).toMatch(/읍면사무소/);
  });

  it("keeps Jeju charter-bus reel facts complete and off the housing hook", () => {
    const plan = buildReelVideoPlan({
      slug: "2026년-제주-전세버스-고용안정-지원금-최대-14억-원-fpjbqyhm",
      title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원",
      category: "소상공인",
      meta_description: "2026년 제주지역 전세버스 업체에 최대 14억 원의 지원금을 제공하며, 구체적인 자격과 신청 방법은 추후 공고를 확인합니다.",
      content: `
<ul><li>사업자등록증상 주된 사업장 소재지가 제주특별자치도 내에 위치한 전세버스 운송 사업자</li></ul>
<p>예를 들어, 신청일 기준 이전 3개월 또는 6개월 동안 고용 인원 변동이 없거나, 감소율이 일정 기준 이하인 경우 등이 해당될 수 있습니다.</p>
<ol><li><h3>온라인 또는 방문 신청</h3><p>신청 방법은 온라인 접수 또는 방문 접수가 될 수 있습니다.</p></li></ol>
`,
    });
    const text = plan.slides.map((slide) => `${slide.sub ?? ""}\n${slide.body}\n${(slide.items ?? []).join("\n")}`).join("\n");
    expect(plan.slides[0].sub).toBe("사장님이면 저장 · 신청 전 3개");
    expect(text).not.toContain("월세·전세 보는 사람");
    expect(text).not.toMatch(/예를 들어|일정 기준 이하/);
    expect(text).toContain("전세버스 운송 사업자");
    expect(text).toMatch(/온라인 접수 또는 방문 접수/);
    expect(text).not.toMatch(/온라인 또는 방문 신청/);
    expect(text).not.toMatch(/제공하며$|지원금을$|될 수$/m);
    expect(plan.slides[5].items?.join(" ")).toMatch(/최대 14억 원/);
  });
});
