import { describe, expect, it, vi } from "vitest";
import {
  compareInstagramTopics,
  fetchLiveInstagramCaptions,
  findDuplicateInstagramTopic,
  loadInstagramTopicHistory,
  type InstagramTopicRecord,
} from "@/lib/instagram-topic-dedupe";

const rewrittenBoeun = {
  id: "post-new",
  slug: "boeun-youth-rent-2026",
  title: "2026 보은군 청년 소상공인 점포 임차료 지원",
  content: "보은군 청년 소상공인 점포 임차료를 지원합니다. 대상 신청 기간 서류 문의 ".repeat(20),
  meta_description: "보은군 청년 소상공인의 점포 임차료 지원 대상과 신청 방법을 정리했습니다.",
  category: "소상공인",
  tags: ["보은군", "임차료"],
};

describe("instagram topic dedupe", () => {
  it("blocks a rewritten article about the same local policy", () => {
    const history: InstagramTopicRecord[] = [
      {
        source: "blog_post",
        id: "post-old",
        slug: "boeun-youth-store-rent",
        title: "보은군 청년 소상공인 임차료 월 30만원",
        text: "보은군 청년 소상공인 임차료 월 30만원\n보은군 청년 점포 임차료 지원",
      },
    ];

    const result = findDuplicateInstagramTopic(rewrittenBoeun, history);
    expect(result.duplicate).toBe(true);
    if (!result.duplicate) return;
    expect(result.matchedTitle).toContain("보은군");
    expect(result.overlappingTokens.length).toBeGreaterThan(0);
  });

  it("blocks a candidate that overlaps a live Instagram caption", () => {
    const history: InstagramTopicRecord[] = [
      {
        source: "instagram_media",
        id: "17890001",
        title: "에너지바우처 신청 대상과 지원 내용",
        text: "에너지바우처 신청 전에 확인하세요\n\n에너지바우처 지원 대상과 신청 방법\n\n기초생활 에너지바우처 안내",
      },
    ];

    const result = findDuplicateInstagramTopic(
      {
        slug: "energy-voucher-2026",
        title: "2026 에너지바우처 지원 대상 안내",
        content: "에너지바우처 신청 대상과 지원 금액을 공식 안내 기준으로 정리했습니다. ".repeat(12),
        meta_description: "에너지바우처 신청 방법과 지원 대상",
        category: "복지",
        tags: ["에너지바우처"],
      },
      history,
    );

    expect(result.duplicate).toBe(true);
    if (!result.duplicate) return;
    expect(result.matchedSource).toBe("instagram_media");
    expect(result.matchedId).toBe("17890001");
  });

  it("treats alias spellings of the same unique program as duplicates", () => {
    const result = compareInstagramTopics(
      "고향사랑기부제 세액공제 안내",
      "고향사랑기부 답례품 신청 방법",
    );
    expect(result.duplicate).toBe(true);
  });

  it("lets different regions and different policies pass", () => {
    const seoulVsBusan = compareInstagramTopics(
      "서울 청년월세 지원 신청 안내",
      "부산 청년 창업 지원 모집 안내",
    );
    expect(seoulVsBusan.duplicate).toBe(false);

    const history: InstagramTopicRecord[] = [
      {
        source: "blog_post",
        id: "busan-startup",
        slug: "busan-youth-startup",
        title: "부산 청년 창업 지원사업 모집",
        text: "부산 청년 창업 지원사업 모집",
      },
    ];
    const result = findDuplicateInstagramTopic(
      {
        slug: "seoul-youth-rent",
        title: "서울 청년월세 지원 신청 안내",
        content: "서울 거주 청년 월세 지원 대상 신청 기간 서류 문의 ".repeat(16),
        meta_description: "서울 청년 월세 지원",
        category: "주거",
        tags: ["서울", "청년"],
      },
      history,
    );
    expect(result.duplicate).toBe(false);
  });

  it("treats rewritten titles for the same city benefit as duplicates", () => {
    const sameCity = compareInstagramTopics(
      "보은군 청년 소상공인 임차료 월 30만원",
      "2026 보은군 청년 소상공인 점포 임차료 지원",
    );
    expect(sameCity.duplicate).toBe(true);
  });

  it("falls back to DB history when the live Graph caption lookup fails", async () => {
    const admin = {
      from: () => ({
        select: () => ({
          not: () => ({
            order: () => ({
              limit: async () => ({
                data: [
                  {
                    id: "db-1",
                    slug: "culture-nuri",
                    title: "문화누리카드 신청 안내",
                    meta_description: "문화누리카드 지원",
                    content: "문화누리카드 발급 대상",
                    instagram_media_id: "media-1",
                    instagram_published_at: "2026-12-01T00:00:00.000Z",
                  },
                ],
                error: null,
              }),
            }),
          }),
        }),
      }),
    };

    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("graph down");
    }));

    const history = await loadInstagramTopicHistory({
      admin: admin as never,
      token: "token",
      userId: "ig-user",
    });

    expect(history.liveLookup).toBe("failed");
    expect(history.records).toHaveLength(1);
    expect(history.records[0]?.title).toContain("문화누리카드");

    const duplicate = findDuplicateInstagramTopic(
      {
        slug: "culture-nuri-rewrite",
        title: "2026 문화누리카드 지원 대상과 신청 방법",
        content: "문화누리카드 발급 대상 신청 기간 서류 문의 ".repeat(16),
        meta_description: "문화누리카드 신청",
        category: "문화",
        tags: ["문화누리카드"],
      },
      history.records,
    );
    expect(duplicate.duplicate).toBe(true);
  });

  it("reads recent live captions when Graph lookup succeeds", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({
        data: [{ id: "live-1", caption: "실업급여 신청 방법과 수급 기간" }],
      }), { status: 200 }),
    ));

    const live = await fetchLiveInstagramCaptions("token", "ig-user");
    expect(live).toEqual([
      expect.objectContaining({
        source: "instagram_media",
        id: "live-1",
        text: "실업급여 신청 방법과 수급 기간",
      }),
    ]);
  });
});
