import { describe, expect, it } from "vitest";
import { buildCardnewsPlan } from "@/lib/instagram/cardnews-plan";
import { clampCardText, isNonFactCardText, stripCardLabel } from "@/lib/instagram/cardnews-facts";
import { CARDNEWS_RENDER_VERSION } from "@/lib/instagram/cardnews-version";

const sample = {
  slug: "youth-rent",
  title: "2026년 서울 청년 월세 지원 신청 안내",
  category: "주거",
  meta_description: "소득 조건을 충족한 청년에게 월 최대 20만원을 지원합니다.",
  content: `
| 지원 대상 | 서울 거주 무주택 청년 |
| 지원 혜택 | 월 최대 20만원 월세 지원 |
| 신청 방법 | 주민센터 방문 신청 |
문의 1350
`,
};

const boeun = {
  slug: "sv8bkreo",
  title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원",
  category: "소상공인",
  meta_description:
    "2026년 보은군 청년 소상공인에게 월 최대 30만원의 점포 임차료를 지원합니다. 보은군 6개월 이상 거주 만 18~45세 청년 소상공인 중 사업자등록 5년 이내, 세금 300만원 이하 조건입니다.",
  content: `
<p><strong>보은군 청년 소상공인 점포 임차료 지원사업</strong>은 보은군에 거주하며 사업을 운영하는 청년 소상공인의 임차료 부담을 덜어주어 안정적인 자립을 돕는 제도입니다.</p>
<h2>지원 내용은 무엇인가요?</h2>
<p>본 사업은 2026년 10월부터 11월까지 납부한 점포 임차료를 지원하며, 월 최대 <strong>30만 원</strong>까지 임차료 지원금을 받을 수 있습니다.</p>
<table>
<thead>
<tr>
<th>지원 대상</th>
<th>지원 금액</th>
<th>신청 기간</th>
<th>신청 방법</th>
</tr>
</thead>
<tbody>
<tr>
<td>보은군 청년 소상공인</td>
<td>월 최대 <strong>30만 원</strong> (2026년 10월~12월분)</td>
<td>2026년 4분기 (공고 확인 필요)</td>
<td>온라인 (비즈정보 원스톱 서비스)</td>
</tr>
</tbody>
</table>
<h2>신청 자격 한눈에</h2>
<ul>
<li>✓ 공고일 기준 보은군에 주민등록을 두고 <strong>6개월 이상</strong> 계속 거주한 청년</li>
<li>✓ 청년 연령 기준: <strong>만 18세 이상 만 45세 이하</strong></li>
</ul>
<h2>어떻게 신청하나요?</h2>
<p>보은군 청년 소상공인 점포 임차료 지원사업 신청은 온라인으로 진행됩니다.</p>
`,
};

const gangneung = {
  slug: "37o84x38",
  title: "2026년 강릉시 어르신 이·미용비 지원: 저소득 65세 이상 혜택",
  category: "노년",
  meta_description:
    "2026년 강릉시 저소득 어르신은 이·미용권을 반기별 4매, 연 8매 받을 수 있습니다. 만 65세 이상 생계·의료 수급자가 대상입니다.",
  content: `
<p><strong>강릉시 어르신 이·미용비 지원 사업</strong>은 강릉시가 저소득 취약계층 어르신들의 보건복지 증진을 위해 마련한 제도입니다.</p>
<h2>지원 내용은 무엇인가요?</h2>
<table>
  <thead>
    <tr>
      <th>지원 대상</th>
      <th>지원 내용</th>
      <th>신청 시기</th>
      <th>신청 방법</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>강릉시 만 <strong>65세</strong> 이상 생계·의료 수급자</td>
      <td>이·미용권 (반기별 <strong>4매</strong> / 연 <strong>8매</strong>)</td>
      <td>상시 (정책 확인 필요)</td>
      <td>거주지 행정복지센터 방문</td>
    </tr>
  </tbody>
</table>
<ul>
  <li>✓ 강원특별자치도 강릉시에 거주하는 만 <strong>65세</strong> 이상 어르신</li>
  <li>✓ 국민기초생활보장법에 따른 생계급여 수급자</li>
</ul>
`,
};

const yangyang = {
  slug: "c6lawr8x",
  title: "2026년 양양군 출산장려금: 셋째 출산 시 최대 1,500만원 지원",
  category: "육아·가족",
  meta_description:
    "셋째 자녀 출산 시 강원 양양군에서 최대 1,500만원의 출산장려금을 지원합니다. 양양군 거주 조건 및 신청 방법을 확인하세요.",
  content: `
<p><strong>출산장려금지원</strong>은 양양군이 인구 감소에 대응하기 위한 제도입니다.</p>
<h2>어떤 지원을 받을 수 있나요?</h2>
<table>
<tr><th>지원 대상</th><th>지원 금액 (2026년 기준)</th><th>신청 방법</th></tr>
<tr><td>양양군 출산 가정</td><td>첫째: <strong>200만 원</strong> (일시금)<br>둘째: <strong>500만 원</strong> (일시금)<br>셋째 이상: <strong>1,500만 원</strong> (일시금)</td><td>읍면사무소 방문 신청</td></tr>
</table>
<ul>
<li>✓ 부 또는 모 중 <strong>1명 이상</strong>이 출생일 기준 <strong>6개월 이상</strong> 양양군에 주민등록을 두고 실제 거주해야 합니다.</li>
</ul>
`,
};

function planText(plan: ReturnType<typeof buildCardnewsPlan>): string {
  return plan.cards
    .flatMap((card) => [card.headline, card.subline, card.hero, ...card.items])
    .filter(Boolean)
    .join("\n");
}

describe("buildCardnewsPlan", () => {
  it("builds a 7-card v2 plan with the required layouts", () => {
    const plan = buildCardnewsPlan(sample);
    expect(plan.version).toBe(CARDNEWS_RENDER_VERSION);
    expect(plan.cards).toHaveLength(7);
    expect(plan.cards.map((card) => card.layout)).toEqual([
      "cover",
      "metric",
      "checklist",
      "point",
      "point",
      "checklist",
      "outro",
    ]);
    expect(plan.briefingLabel).toBe("keepioo 정책 브리핑");
    expect(plan.accent).toBe("#FFD54F");
    expect(plan.cards[0].headline).toContain("청년 월세");
    expect(plan.cards[1].hero).toMatch(/20만\s*원/);
    expect(plan.cards[2].items.join(" ")).toContain("서울 거주 무주택 청년");
    expect(plan.cards[3].items.join(" ")).toContain("주민센터 방문 신청");
    expect(plan.cards[3].items.join(" ")).not.toMatch(/^방법 | 방법 /);
    expect(plan.cards[5].items.join(" ")).not.toMatch(/대상 대상|지원 지원|신청 방법/);
    expect(plan.cards[4].items.join(" ")).toContain("1350");
    expect(plan.cards[6].items.join(" ")).toContain("@keepioo_official");
    expect(plan.cards[6].items.join(" ")).toContain("keepioo.com");
    expect(plan.cards[6].items.join(" ")).toContain("DM 링크");
  });

  it("uses the AI coral briefing badge when the topic is AI", () => {
    const plan = buildCardnewsPlan({
      ...sample,
      title: "2026년 생성형 AI 바우처 지원",
      category: "AI",
    });
    expect(plan.briefingLabel).toBe("keepioo AI 브리핑");
    expect(plan.accent).toBe("#FF7A6E");
  });

  it("does not strip particles from question headings like 지원 내용은 무엇인가요?", () => {
    expect(stripCardLabel("지원 내용은 무엇인가요?")).toBe("지원 내용은 무엇인가요?");
    expect(stripCardLabel("지원은 무엇인가요?")).toBe("지원은 무엇인가요?");
    expect(isNonFactCardText("지원 내용은 무엇인가요?")).toBe(true);
    expect(isNonFactCardText("신청 방법")).toBe(true);
    expect(isNonFactCardText("(2026년 기준) 신청 방법")).toBe(true);
    expect(stripCardLabel("지원 대상: 서울 거주 무주택 청년")).toBe("서울 거주 무주택 청년");
  });

  it("clamps on word boundaries without leaving dangling particles or stacked ellipsis", () => {
    const clamped = clampCardText("보은군 청년 소상공인 점포 임차료 지원사업은 보은군에 거주하며 사업을 운영합니다", 28);
    expect(clamped).not.toMatch(/\s[은는이가을를]$/);
    expect(clamped).not.toContain("지원사업 은");
    expect(clamped).not.toMatch(/\.{3,}|…/);
    expect(clamped.length).toBeLessThanOrEqual(28);
    const sentence = clampCardText("월 최대 30만원의 점포 임차료를 지원합니다. 추가 안내는 공고를 확인하세요.", 36);
    expect(sentence).not.toMatch(/다\.\.\.\.|다\.…|합니다\.\.\./);
    const cutLabel = clampCardText("첫째: 200만 원 (일시금) 둘째: 500만 원 (일시금) 셋째 이상: 1,500만 원 (일시금)", 48);
    expect(cutLabel).not.toMatch(/셋째 이상:?$/);
    expect(cutLabel).not.toMatch(/[:：]$/);
  });

  it("extracts Boeun rent facts from question headings, summary tables, and bullets", () => {
    const plan = buildCardnewsPlan(boeun);
    const text = planText(plan);
    expect(text).not.toMatch(/은 무엇인가요|지원 은 무엇인가요/);
    expect(text).not.toContain("지원사업 은 보은군에");
    expect(plan.cards[1].hero).toMatch(/30만\s*원/);
    expect(plan.cards[1].subline).not.toMatch(/무엇인가요|신청 방법/);
    expect(`${plan.cards[1].subline} ${plan.cards[1].items.join(" ")}`).not.toMatch(/300만\s*원|조건입니다/);
    expect(plan.cards[2].items.join(" ")).toMatch(/보은군 청년 소상공인|6개월 이상/);
    expect(plan.cards[2].items.join(" ")).not.toMatch(/돕는 제도입니다/);
    expect(plan.cards[3].items.join(" ")).toMatch(/비즈정보|온라인/);
    expect(plan.cards[5].items[0]).toMatch(/^대상 /);
    expect(plan.cards[5].items[1]).toMatch(/^지원 /);
    expect(plan.cards[5].items[2]).toMatch(/^신청 /);
    expect(plan.cards[5].items.join(" ")).not.toMatch(/무엇인가요|지원 내용은|신청 방법$/);
    expect(plan.cards[5].items.join(" ")).not.toMatch(/대상 대상|지원 지원/);
    expect(plan.cards[5].items[2]).toMatch(/비즈정보|온라인/);
    expect(plan.cards[5].subline).toBe("");
    expect(plan.cards[5].items.join(" ")).not.toMatch(/\.{3,}|…/);
    expect(text).not.toMatch(/<\/?strong>/);
    expect(plan.cards[1].lines).toEqual(["월 최대 30만원 지원"]);
    expect(plan.cards[1].items).toEqual(["월 최대 30만원 지원"]);
    expect(plan.cards[1].subline).toBe("월 최대 30만원 지원");
    expect(plan.cards[1].lines.some((line, index, all) =>
      index > 0 && line.replace(/\s+/g, "") === all[index - 1].replace(/\s+/g, ""),
    )).toBe(false);
  });

  it("does not repeat the same rewritten metric line on card 2", () => {
    const plan = buildCardnewsPlan(sample);
    expect(plan.cards[1].lines).toEqual(["월 최대 20만원 지원"]);
    expect(new Set(plan.cards[1].lines.map((line) => line.replace(/\s+/g, ""))).size).toBe(plan.cards[1].lines.length);
  });

  it("does not put 은 무엇인가요? on the Gangneung senior metric hero", () => {
    const plan = buildCardnewsPlan(gangneung);
    const text = planText(plan);
    expect(plan.cards[1].hero).not.toMatch(/무엇인가요/);
    expect(plan.cards[1].subline).not.toMatch(/무엇인가요/);
    expect(text).not.toMatch(/은 무엇인가요/);
    expect(plan.cards[1].hero).toMatch(/8매|4매|이·미용권/);
    expect(`${plan.cards[1].subline} ${plan.cards[1].items.join(" ")}`).toMatch(/이·미용권|8매|4매/);
    expect(plan.cards[3].items.join(" ")).toMatch(/행정복지센터/);
    expect(plan.cards[5].items.join(" ")).not.toMatch(/무엇인가요|지원 내용$/);
  });

  it("keeps Yangyang birth-grant table facts and drops TOC headings like (2026년 기준) 신청 방법", () => {
    const plan = buildCardnewsPlan(yangyang);
    const text = planText(plan);
    expect(plan.cards[1].hero).toMatch(/1,?500만\s*원/);
    expect(plan.cards[1].subline).not.toMatch(/신청 방법|\(2026년 기준\)/);
    expect(plan.cards[1].subline).not.toMatch(/셋째 이상:?$/);
    expect(`${plan.cards[1].subline} ${plan.cards[1].items.join(" ")}`).toMatch(/1,?500만\s*원/);
    expect(text).not.toMatch(/\(2026년 기준\) 신청 방법/);
    expect(plan.cards[5].items.join(" ")).not.toMatch(/지원 \(2026년 기준\) 신청 방법/);
    expect(plan.cards[2].items.join(" ")).toMatch(/양양군 출산 가정|6개월 이상/);
    expect(plan.cards[3].items.join(" ")).toMatch(/읍면사무소/);
    expect(plan.cards[5].items[1]).toMatch(/1,?500만\s*원/);
    expect(plan.cards[3].items.join(" ")).not.toMatch(/6개월 이상/);
    expect(text).not.toMatch(/<\/?strong>/);
  });
});

const jejuBus = {
  slug: "2026년-제주-전세버스-고용안정-지원금-최대-14억-원-fpjbqyhm",
  title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원",
  category: "소상공인",
  meta_description:
    "제주 전세버스업 고용안정 지원금은 어려운 경영 환경 속 고용 유지를 위한 제도입니다. 2026년 제주지역 전세버스 업체에 최대 14억 원의 지원금을 제공하며, 구체적인 자격과 신청 방법은 추후 제주특별자치도청 공식 공고를 통해 확인할 수 있습니다.",
  content: `
<p>제주 전세버스업 고용안정 지원금은 제주특별자치도에 사업자 등록을 마친 전세버스 업체라면 대상이 될 수 있습니다.</p>
<ul>
<li>✓ 사업자등록증상 주된 사업장 소재지가 <strong>제주특별자치도</strong> 내에 위치한 전세버스 운송 사업자</li>
</ul>
<p>예를 들어, 신청일 기준 이전 <strong>3개월</strong> 또는 <strong>6개월</strong> 동안 고용 인원 변동이 없거나, 감소율이 일정 기준 이하인 경우 등이 해당될 수 있습니다.</p>
<ol>
<li>
<h3>온라인 또는 방문 신청</h3>
<p>신청 방법은 온라인 접수 또는 방문 접수가 될 수 있습니다. 온라인 접수의 경우 전용 시스템을 통해 신청합니다.</p>
</li>
</ol>
<p>Q. 지원금 신청은 어떻게 할 수 있나요? A. 신청 방법은 추후 제주특별자치도청에서 공지할 예정입니다. 온라인 또는 방문 신청이 될 가능성이 높습니다.</p>
`,
};

describe("Jeju charter-bus card news copy", () => {
  it("keeps complete summary phrases and does not treat 전세버스 as housing 전세", () => {
    const plan = buildCardnewsPlan(jejuBus);
    const text = planText(plan);
    expect(plan.coverVariant).toMatch(/benefit|deadline|checklist/);
    expect(plan.cards[0].subline).toBe(plan.coverHookLabel);
    expect(plan.cards[0].subline).toMatch(/사장님이면 저장/);
    expect(plan.cards[0].subline).not.toContain("월세·전세");
    expect(plan.cards[2].items.join(" ")).toContain("전세버스 운송 사업자");
    expect(plan.cards[2].items.join(" ")).not.toMatch(/예를 들어|일정 기준 이하/);
    expect(plan.cards[3].items.join(" ")).toMatch(/온라인 접수 또는 방문 접수/);
    expect(plan.cards[3].items.join(" ")).not.toMatch(/온라인 또는 방문 신청/);
    expect(plan.cards[3].items.join(" ")).not.toMatch(/온라인 또는 방문 신청 신청 방법/);
    expect(plan.cards[3].items).toHaveLength(1);
    expect(plan.cards[3].lines.filter((line) => /온라인/.test(line) && /방문/.test(line))).toHaveLength(1);
    expect(plan.cards[3].items.join(" ")).not.toMatch(/될 수 있습니다/);
    expect(plan.cards[3].items.join(" ")).not.toMatch(/^Q\.| Q\./);
    expect(plan.cards[5].items[0]).toMatch(/전세버스 운송 사업자$/);
    expect(plan.cards[5].items[1]).toMatch(/최대 14억 원/);
    expect(plan.cards[5].items[2]).toMatch(/온라인 접수 또는 방문 접수/);
    expect(plan.cards[5].items[2]).not.toMatch(/될 수 있습니다/);
    expect(plan.cards[5].items.join(" ")).not.toMatch(/제공하며$|될 수$|전세버스$/);
    expect(text).not.toMatch(/예를 들어/);
    for (const item of plan.cards[5].items) {
      expect(item).not.toMatch(/(?:하며|하고|되며|지원금을|제공하며|될 수)$/);
    }
  });

  it("does not clamp long facts into unfinished connective endings", () => {
    expect(clampCardText("2026년 제주지역 전세버스 업체에 최대 14억 원의 지원금을 제공하며, 구체적인 자격은 공고에서 확인합니다.", 42))
      .toMatch(/최대 14억 원/);
    expect(clampCardText("사업자등록증상 주된 사업장 소재지가 제주특별자치도 내에 위치한 전세버스 운송 사업자", 42))
      .not.toMatch(/전세버스$/);
  });

  it("drops duplicated apply heading and body lines from the production Jeju article", () => {
    const plan = buildCardnewsPlan({
      ...jejuBus,
      content: `
<h2>어떻게 신청하나요?</h2>
<p>제주 전세버스업 고용안정 지원금의 신청 방법은 아직 구체적으로 공지되지 않았습니다. 하지만 유사한 정책들의 사례를 보면 다음과 같은 단계로 진행될 가능성이 높습니다. 정확한 신청 방법과 절차는 제주특별자치도청의 공식 공고를 반드시 확인해야 합니다.</p>
<ol>
<li>
<h3>온라인 또는 방문 신청</h3>
<p>신청 방법은 온라인 접수 또는 방문 접수가 될 수 있습니다. 온라인 접수의 경우, 제주특별자치도 또는 관련 기관의 전용 시스템을 통해 신청서와 증빙 서류를 업로드하게 됩니다. 방문 접수의 경우, 지정된 장소에 직접 방문하여 서류를 제출합니다.</p>
</li>
</ol>
<ul>
<li>✓ 사업자등록증상 주된 사업장 소재지가 <strong>제주특별자치도</strong> 내에 위치한 전세버스 운송 사업자</li>
</ul>
`,
    });
    const applyText = `${plan.cards[3].subline} ${plan.cards[3].lines.join(" ")} ${plan.cards[3].items.join(" ")}`;
    expect(applyText).toMatch(/공지되지 않았습니다|공식 공고/);
    expect(applyText).not.toMatch(/온라인 또는 방문 신청/);
    expect(applyText).not.toMatch(/14억/);
    expect(plan.cards[3].lines.join(" ")).not.toMatch(/될 수 있습니다/);
    expect(plan.cards[3].lines).toEqual([
      "신청 방법은 아직 구체적으로 공지되지 않았습니다.",
      "정확한 신청 방법과 절차는 제주특별자치도청의 공식 공고를 반드시 확인해야 합니다.",
    ]);
    expect(plan.cards[3].lines.some((line, index, all) =>
      all.some((other, otherIndex) => otherIndex !== index && /온라인/.test(line) && /방문/.test(line) && /온라인/.test(other) && /방문/.test(other)),
    )).toBe(false);
    expect(plan.cards[5].items[2]).toMatch(/^신청 /);
    expect(plan.cards[5].items[2]).toMatch(/공지|공고/);
    expect(plan.cards[5].items.join(" ")).not.toMatch(/제공하며$|될 수$|전세버스$/);
  });
});
