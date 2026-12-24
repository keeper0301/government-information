import { describe, expect, it } from "vitest";
import {
  buildInstagramCaption,
  getLinkInBioText,
  resolveInstagramCommentKeyword,
} from "@/lib/instagram/caption";

describe("buildInstagramCaption", () => {
  const baseInput = {
    title: "2026년 경기도 청년 기본소득 — 분기 25만원",
    meta_description: "만 24세 경기도 청년에게 분기별 25만원을 지급하는 기본소득 제도.",
    category: "청년",
    tags: ["청년", "기본소득", "경기도"],
    content: "자세한 내용은 https://www.bokjiro.go.kr/example 에서 확인하세요. 대상은 경기도 거주 청년입니다.",
    detailUrl: "https://www.keepioo.com/blog/2026-경기도-청년",
  };

  it("한 줄 훅으로 시작하고 공식 출처 URL을 맨 끝 단독 줄에 둔다", () => {
    const caption = buildInstagramCaption(baseInput);
    const lines = caption.split("\n");
    expect(lines[0]).toBe("청년·학생에게 공유 · 나이·기간");
    expect(caption).toContain("2026년 경기도 청년 기본소득");
    expect(caption).toContain("✅");
    expect(caption).toContain("댓글에 \"청년지원\"라고");
    expect(caption).toContain("DM으로 안내");
    expect(caption).toContain("DM으로 보내드려요");
    expect(caption).toContain("keepioo.com");
    expect(lines.at(-1)).toBe("https://www.bokjiro.go.kr/example");
  });

  it("사진 출처를 캡션에 넣지 않는다", () => {
    const caption = buildInstagramCaption(baseInput);
    expect(caption).not.toMatch(/사진 출처|unsplash|pexels|자료사진/i);
  });

  it("사장님·주거 등 audience-first 저장/공유 이유를 캡션 첫 줄에 노출한다", () => {
    const smallBiz = buildInstagramCaption({
      ...baseInput,
      title: "2026년 공주시 위기상권 소상공인 신용보증 지원",
      meta_description: "소상공인 신용보증 신청 조건과 접수처를 정리했습니다.",
      category: "소상공인",
    });
    expect(smallBiz.split("\n")[0]).toBe("사장님이면 저장 · 신청 전 3개");

    const housing = buildInstagramCaption({
      ...baseInput,
      title: "2026년 서울 청년 전월세보증금 지원",
      meta_description: "무주택 청년의 전월세 보증금 지원 조건 안내.",
      category: "주거",
    });
    expect(housing.split("\n")[0]).toBe("월세·전세 보는 사람에게 공유 · 조건 3개");
  });

  it("공식 링크가 없으면 keepioo 상세 URL을 마지막 줄에 둔다", () => {
    const caption = buildInstagramCaption({
      ...baseInput,
      content: "대상과 신청 방법을 확인하세요.",
    });
    expect(caption).toContain(baseInput.detailUrl);
    expect(caption.split("\n").at(-1)).toBe("keepioo.com");
  });

  it("카테고리 기반 댓글 키워드 resolver는 유지한다", () => {
    expect(resolveInstagramCommentKeyword(baseInput)).toBe("청년지원");
  });

  it("Instagram 발행 표면의 저가 클릭 유도 문구를 정책 브랜드형으로 정리", () => {
    const caption = buildInstagramCaption({
      ...baseInput,
      title: "2026년 인천 블록체인 도입 컨설팅 중소기업 성장 기회 놓치면 후회",
      meta_description: "마감부터 봐야 해요. 바로가기 👇👇",
    });

    expect(caption).toContain("2026년 인천 블록체인 도입 컨설팅 중소기업 지원 내용 확인");
    expect(caption).toContain("신청 기간을 먼저 확인하세요");
    expect(caption).not.toContain("놓치면 후회");
    expect(caption).not.toContain("바로가기 👇");
  });

  it("제목에 금지 문구(함께 성장)가 있어도 throw 안 함 (인용된 정책명 면제)", () => {
    const input = {
      ...baseInput,
      title: "2026년 중소기업 미래내일 일경험 — 청년과 함께 성장할 기업 모집",
      meta_description:
        "청년 일경험 기회를 제공할 중소기업을 모집하는 정부 지원 사업.",
    };
    expect(() => buildInstagramCaption(input)).not.toThrow();
    const caption = buildInstagramCaption(input);
    expect(caption).toContain("함께 성장할 기업");
  });

  it("meta_description 에 든 금지 문구는 여전히 throw (자체 문체 검증 유지)", () => {
    const input = {
      ...baseInput,
      title: "2026년 경기도 청년 기본소득 — 분기 25만원",
      meta_description: "여러분 이번 글에서는 청년 기본소득을 소개합니다.",
    };
    expect(() => buildInstagramCaption(input)).toThrow();
  });
});

describe("getLinkInBioText", () => {
  it("keepioo URL 포함", () => {
    expect(getLinkInBioText()).toContain("https://www.keepioo.com");
  });
});
