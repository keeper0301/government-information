import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CARDNEWS_BLOCKED_PHOTO_RE, pickCardnewsPhotos } from "@/lib/instagram/cardnews-photos";
import { POLICY_PHOTO_ASSETS } from "@/lib/instagram/policy-photo-assets";
import { collectRecentPhotoFiles, photoFilesBySlugFromPublishActions } from "@/lib/instagram/recent-photo-history";
import { orderPhotoFilesByRecentUse } from "@/lib/instagram/policy-photo-pool";

const JEJU_CHARTER = {
  title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원",
  category: "소상공인",
};

describe("pickCardnewsPhotos", () => {
  it("prefers Korean housing imagery and never returns blocked stock or face photos", () => {
    const photos = pickCardnewsPhotos({
      title: "2026년 서울 청년 월세 지원",
      category: "주거",
      count: 7,
    });
    expect(photos).toHaveLength(7);
    expect(photos[0].filePath).toMatch(/housing-apartments|bukchon|seoul-city/);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(CARDNEWS_BLOCKED_PHOTO_RE);
      expect(photo.filePath).not.toMatch(/tour-guide|vaccination|calculator|dog\.webp|hanbok|pregnancy/);
      expect(photo.filePath).not.toMatch(/hipass|seoul-bus/);
    }
  });

  it("maps small-business rent posts to market photos instead of apartments, highway, or bus stills", () => {
    const photos = pickCardnewsPhotos({
      title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원",
      category: "소상공인",
      count: 7,
    });
    expect(photos[0].filePath).toMatch(/market|gwangjang|korea-garden/);
    expect(photos[0].topic).toBe("business");
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/housing-apartments|hipass|seoul-bus|seoul-city|bukchon|jeongeup-market|dongnae/);
      expect(photo.filePath).not.toMatch(/daejeon-|gwangjang|mangwon|gukje|yangdong|chilseong|myeongdeok|yangnyeong|coex|bexco|kintex/);
      expect(photo.filePath).not.toMatch(CARDNEWS_BLOCKED_PHOTO_RE);
    }
  });

  it("keeps Hipass and Seoul bus photos on transport topics only", () => {
    const nationwide = pickCardnewsPhotos({
      title: "고속도로 하이패스 통행료 할인 신청",
      category: "교통",
      count: 7,
    });
    expect(nationwide[0].topic).toBe("highway");
    expect(nationwide.some((photo) => /korea-highway/.test(photo.filePath))).toBe(true);
    expect(nationwide.some((photo) => /hipass|seoul-bus/.test(photo.filePath))).toBe(false);

    const seoul = pickCardnewsPhotos({
      title: "서울 고속도로 하이패스 통행료 할인 신청",
      category: "교통",
      count: 7,
    });
    expect(seoul.some((photo) => /hipass/.test(photo.filePath))).toBe(true);
    expect(seoul.some((photo) => /seoul-bus/.test(photo.filePath))).toBe(false);
  });

  it("maps charter-bus support to bus stills instead of Hipass toll photos or housing shots", () => {
    const photos = pickCardnewsPhotos({
      title: "2026년 서울 전세버스 고용안정 지원금, 최대 14억 원",
      category: "소상공인",
      count: 7,
    });
    expect(photos[0].topic).toBe("transport");
    expect(photos.some((photo) => /seoul-bus/.test(photo.filePath))).toBe(true);
    expect(photos.some((photo) => /korea-charter-buses/.test(photo.filePath))).toBe(true);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/hipass|housing-apartments/);
    }
  });

  it("maps Jeju charter-bus cards onto Jeju and Korean coach photos without repeats", () => {
    const photos = pickCardnewsPhotos({ ...JEJU_CHARTER, count: 7 });
    expect(photos[0].topic).toBe("transport");
    expect(photos[0].filePath).toMatch(/jeju-bus/);
    const files = photos.map((photo) => photo.filePath);
    expect(new Set(files).size).toBe(7);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/hipass|seoul-bus|seoul-city|bukchon|sarangchae|deoksugung|housing-apartments|rural-trip/);
      expect(photo.filePath).toMatch(/jeju-|korea-charter-buses|korea-highway|hallasan-crater/);
    }
  });

  it("maps Jeju non-transport posts to Jeju place photos instead of apartments or fields", () => {
    const photos = pickCardnewsPhotos({
      title: "2026년 서귀포시 청년 월세 지원",
      category: "주거",
      count: 7,
    });
    expect(photos[0].filePath).toMatch(/hallasan-crater|jeju-yeondong|jeju-sinjeju|jeju-city-hall|jeju-yongmeori|jeju-stone-park|jeju-dongmun-market|jeju-jungang-mall/);
    for (const photo of photos) {
      expect(photo.filePath).not.toMatch(/housing-apartments|rural-trip|seoul-bus|seoul-city|bukchon/);
      expect(photo.filePath).toMatch(/jeju-|hallasan-crater/);
    }
  });

  it("maps Jeju market posts to Jeju market stills instead of other-city markets", () => {
    const photos = pickCardnewsPhotos({
      title: "2026년 제주 동문시장 소상공인 점포 지원",
      category: "소상공인",
      count: 7,
    });
    expect(photos[0].filePath).toMatch(/jeju-dongmun-market|jeju-jungang-mall/);
    for (const photo of photos) {
      expect(photo.filePath).toMatch(/jeju-|hallasan-crater/);
      expect(photo.filePath).not.toMatch(/gukje|yangdong|chilseong|myeongdeok|daejeon-railway|mangwon|housing-apartments/);
    }
  });

  it("keeps city stills off nationwide posts and other named localities", () => {
    const nationwide = pickCardnewsPhotos({
      title: "2026년 소상공인 정책자금 지원",
      category: "소상공인",
      count: 7,
    });
    for (const photo of nationwide) {
      expect(photo.filePath).not.toMatch(/daejeon-|busan-|daegu-|gwangju-|jeju-|seoul-|gwangjang|mangwon|coex|bukchon|hipass|kintex/);
      expect(photo.filePath).not.toMatch(/housing-apartments/);
    }
  });

  it("does not put Seoul landmark photos on other named localities", () => {
    for (const input of [
      { title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원", category: "소상공인" },
      { title: "2026년 강릉시 어르신 이·미용비 지원", category: "노년" },
      { title: "2026년 양양군 출산장려금: 셋째 출산 시 최대 1,500만원 지원", category: "육아·가족" },
    ]) {
      const photos = pickCardnewsPhotos({ ...input, count: 7 });
      for (const photo of photos) {
        expect(photo.filePath).not.toMatch(/seoul-bus|seoul-city|bukchon|sarangchae|deoksugung|hipass|gwangjang|mangwon|coex/);
        expect(photo.filePath).not.toMatch(/daejeon-|busan-|daegu-|gwangju-|jeju-|kintex/);
      }
    }
  });

  it("keeps the Goyang KINTEX still on Goyang and KINTEX posts only", () => {
    const goyang = pickCardnewsPhotos({
      title: "2026년 고양 킨텍스 전시 박람회 참가 지원",
      category: "소상공인",
      count: 7,
    });
    expect(goyang.some((photo) => /kintex/.test(photo.filePath))).toBe(true);
    for (const photo of goyang) {
      expect(photo.filePath).not.toMatch(/daejeon-|busan-|daegu-|gwangju-|jeju-|seoul-|gwangjang|coex/);
    }

    const boeun = pickCardnewsPhotos({
      title: "2026년 보은군 청년 소상공인 점포 임차료 월 30만원 지원",
      category: "소상공인",
      count: 7,
    });
    expect(new Set(boeun.map((photo) => photo.filePath)).size).toBe(7);
    for (const photo of boeun) {
      expect(photo.filePath).not.toMatch(/kintex/);
    }
  });

  it("keeps apartment photos on housing posts only", () => {
    for (const input of [
      { title: "2027년 대구 의료기기 두바이 WHX 참가, 글로벌 마케팅 지원", category: "소상공인" },
      { title: "2026년 대전·세종 양조장 팝업스토어, 동행축제 기획판매전 참여기업 모집", category: "소상공인" },
      { title: "2026년 서남권 BIXPO 전시 공동홍보관 참가 중소기업 모집", category: "소상공인" },
      { title: "2026년 양양군 출산장려금: 셋째 출산 시 최대 1,500만원 지원", category: "육아·가족" },
    ]) {
      const photos = pickCardnewsPhotos({ ...input, count: 7 });
      for (const photo of photos) {
        expect(photo.filePath).not.toMatch(/housing-apartments/);
      }
    }
  });

  it("gives four consecutive policy posts distinct topic-matched covers", () => {
    const posts = [
      {
        slug: "daegu-whx-medical",
        title: "2027년 대구 의료기기 두바이 WHX 참가, 글로벌 마케팅 지원",
        category: "소상공인",
        cover: /daegu-|coex|expo|drum|bexco|kintex|hanbit|busan-container|busan-ferry|busan-port|busan-jagalchi|korea-hanmi|korea-coast-road/,
      },
      {
        slug: "daejeon-popup-brewery",
        title: "2026년 대전·세종 양조장 팝업스토어, 동행축제 기획판매전 참여기업 모집",
        category: "소상공인",
        cover: /daejeon-|market|gwangjang|mangwon|chilseong|myeongdeok|yangnyeong|gukje|yangdong/,
      },
      {
        slug: "southwest-bixpo",
        title: "2026년 서남권 BIXPO 전시 공동홍보관 참가 중소기업 모집",
        category: "소상공인",
        cover: /coex|expo|drum|bexco|kintex|hanbit|busan-container|busan-ferry|busan-port|busan-jagalchi|korea-hanmi/,
      },
      {
        slug: "jeju-charter-bus",
        title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원",
        category: "소상공인",
        cover: /jeju-bus|korea-charter-buses/,
      },
    ];
    const recentPhotoFiles: string[] = [];
    const covers: string[] = [];
    for (const post of posts) {
      const photos = pickCardnewsPhotos({
        title: post.title,
        category: post.category,
        slug: post.slug,
        recentPhotoFiles,
        count: 7,
      });
      expect(photos[0].filePath).toMatch(post.cover);
      expect(photos[0].filePath).not.toMatch(/housing-apartments/);
      covers.push(photos[0].filePath);
      recentPhotoFiles.push(...photos.map((photo) => photo.filePath.split("/").pop() ?? photo.filePath));
    }
    expect(new Set(covers).size).toBe(4);
  });

  it("never reuses photos from earlier posts until the unused pool is exhausted", () => {
    const posts = [
      { slug: "post-1", title: "2027년 대구 의료기기 두바이 WHX 참가, 글로벌 마케팅 지원", category: "소상공인" },
      { slug: "post-2", title: "2026년 대전·세종 양조장 팝업스토어, 동행축제 기획판매전 참여기업 모집", category: "소상공인" },
      { slug: "post-3", title: "2026년 서남권 BIXPO 전시 공동홍보관 참가 중소기업 모집", category: "소상공인" },
      { slug: "post-4", title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원", category: "소상공인" },
    ];
    const recentPhotoFiles: string[] = [];
    const usedByPost: string[][] = [];
    for (const post of posts) {
      const photos = pickCardnewsPhotos({
        ...post,
        recentPhotoFiles,
        count: 7,
      });
      const files = photos.map((photo) => photo.filePath.split("/").pop() ?? photo.filePath);
      expect(new Set(files).size).toBe(7);
      for (const previous of usedByPost) {
        expect(files.filter((file) => previous.includes(file))).toEqual([]);
      }
      usedByPost.push(files);
      recentPhotoFiles.push(...files);
    }
  });

  it("reuses the least recently used photo only after a topic pool is exhausted", () => {
    const first = pickCardnewsPhotos({
      slug: "jeju-charter-1",
      title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원",
      category: "소상공인",
      count: 7,
    });
    const firstFiles = first.map((photo) => photo.filePath.split("/").pop() ?? photo.filePath);
    expect(new Set(firstFiles).size).toBe(7);
    const second = pickCardnewsPhotos({
      slug: "jeju-charter-2",
      title: "2026년 제주 전세버스 기사 고용안정 추가 지원",
      category: "소상공인",
      recentPhotoFiles: firstFiles,
      count: 7,
    });
    expect(second[0].filePath.split("/").pop()).toBe(firstFiles[0]);
  });

  it("does not use transit photos for childbirth or senior welfare posts", () => {
    for (const input of [
      { title: "2026년 양양군 출산장려금: 셋째 출산 시 최대 1,500만원 지원", category: "육아·가족" },
      { title: "2026년 강릉시 어르신 이·미용비 지원", category: "노년" },
    ]) {
      const photos = pickCardnewsPhotos({ ...input, count: 7 });
      for (const photo of photos) {
        expect(photo.filePath).not.toMatch(/hipass|seoul-bus|korea-charter-buses|jeju-bus/);
      }
    }
  });
});

describe("collectRecentPhotoFiles", () => {
  it("uses stored publish photo files instead of replaying the picker", () => {
    const history = collectRecentPhotoFiles([
      {
        slug: "stored-post",
        title: "2026년 소상공인 정책자금 지원",
        category: "소상공인",
        photoFiles: ["bukchon.webp", "seoul-city.webp", "housing-apartments.webp"],
      },
    ]);
    expect(history).toEqual(["bukchon.webp", "seoul-city.webp", "housing-apartments.webp"]);
  });

  it("reconstructs photos from posts published before stored history existed", () => {
    const history = collectRecentPhotoFiles([
      {
        slug: "legacy-business",
        title: "2026년 소상공인 정책자금 지원",
        category: "소상공인",
      },
    ]);
    expect(history).toEqual([
      "housing-apartments.webp",
      "bukchon.webp",
      "seoul-city.webp",
      "housing-apartments.webp",
      "bukchon.webp",
      "seoul-city.webp",
      "housing-apartments.webp",
    ]);
  });

  it("keeps the next post off photos that earlier published posts already used", () => {
    const history = collectRecentPhotoFiles([
      {
        slug: "legacy-business-1",
        title: "2026년 소상공인 정책자금 지원",
        category: "소상공인",
      },
      {
        slug: "legacy-business-2",
        title: "2026년 소상공인 임차료 지원",
        category: "소상공인",
      },
    ]);
    const next = pickCardnewsPhotos({
      slug: "next-business",
      title: "2026년 소상공인 전기요금 지원",
      category: "소상공인",
      recentPhotoFiles: history,
      count: 7,
    }).map((photo) => photo.filePath.split("/").pop() ?? photo.filePath);
    expect(history).toEqual(expect.arrayContaining(["housing-apartments.webp", "bukchon.webp", "seoul-city.webp"]));
    expect(next.filter((file) => history.includes(file))).toEqual([]);
    expect(next).not.toContain("housing-apartments.webp");
    expect(next).not.toContain("bukchon.webp");
    expect(next).not.toContain("seoul-city.webp");
  });

  it("replays consecutive publishes so later posts never reuse earlier photo files", () => {
    const posts = [
      { slug: "post-1", title: "2027년 대구 의료기기 두바이 WHX 참가, 글로벌 마케팅 지원", category: "소상공인" },
      { slug: "post-2", title: "2026년 대전·세종 양조장 팝업스토어, 동행축제 기획판매전 참여기업 모집", category: "소상공인" },
      { slug: "post-3", title: "2026년 서남권 BIXPO 전시 공동홍보관 참가 중소기업 모집", category: "소상공인" },
      { slug: "post-4", title: "2026년 제주 전세버스 고용안정 지원금, 최대 14억 원", category: "소상공인" },
    ];
    const published: Array<(typeof posts)[number] & { photoFiles: string[] }> = [];
    const recentPhotoFiles: string[] = [];
    for (const post of posts) {
      const photoFiles = pickCardnewsPhotos({
        ...post,
        recentPhotoFiles,
        count: 7,
      }).map((photo) => photo.filePath.split("/").pop() ?? photo.filePath);
      published.push({ ...post, photoFiles });
      recentPhotoFiles.push(...photoFiles);
    }
    const history = collectRecentPhotoFiles(published);
    const usedByPost: string[][] = [];
    let offset = 0;
    for (const post of published) {
      const files = history.slice(offset, offset + 7);
      expect(files).toEqual(post.photoFiles);
      expect(files).toHaveLength(7);
      expect(new Set(files).size).toBe(7);
      for (const previous of usedByPost) {
        expect(files.filter((file) => previous.includes(file))).toEqual([]);
      }
      usedByPost.push(files);
      offset += 7;
    }
  });
});

describe("photoFilesBySlugFromPublishActions", () => {
  it("keeps the latest stored photo files for each published slug", () => {
    const bySlug = photoFilesBySlugFromPublishActions([
      { details: { slug: "post-1", plannedPhotoFiles: ["gwangjang-market.webp", "daejeon-market-hall.webp"] } },
      { details: { slug: "post-1", plannedPhotoFiles: ["bukchon.webp"] } },
      { details: { slug: "post-2", plannedPhotoFiles: ["jeju-bus.webp"] } },
    ]);
    expect(bySlug.get("post-1")).toEqual(["gwangjang-market.webp", "daejeon-market-hall.webp"]);
    expect(bySlug.get("post-2")).toEqual(["jeju-bus.webp"]);
  });
});

describe("orderPhotoFilesByRecentUse", () => {
  it("puts unused photos first and reuses the oldest photo only after the pool is exhausted", () => {
    expect(orderPhotoFilesByRecentUse(["a.webp", "b.webp", "c.webp", "d.webp"], ["b.webp", "c.webp"])).toEqual([
      "a.webp",
      "d.webp",
      "b.webp",
      "c.webp",
    ]);
    expect(orderPhotoFilesByRecentUse(["a.webp", "b.webp", "c.webp"], ["c.webp", "a.webp", "b.webp"])).toEqual([
      "c.webp",
      "a.webp",
      "b.webp",
    ]);
  });
});

describe("POLICY_PHOTO_ASSETS", () => {
  it("records only CC0, public domain, or KOGL Type 1 Korean photo sources", () => {
    expect(POLICY_PHOTO_ASSETS.length).toBeGreaterThanOrEqual(8);
    for (const asset of POLICY_PHOTO_ASSETS) {
      expect(["CC0", "Public Domain", "KOGL Type 1"]).toContain(asset.license);
      expect(asset.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(existsSync(join(process.cwd(), "public", "images", "news", asset.file))).toBe(true);
      expect(asset.file).not.toMatch(/doryeong/);
    }
  });
});
