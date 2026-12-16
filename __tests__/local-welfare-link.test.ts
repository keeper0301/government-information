import { expect, it, vi } from "vitest";
import { readPublicProgram } from "@/app/welfare/[id]/public-program";

const single = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from() {
      const query = { select: () => query, not: () => query, eq: () => query, single };
      return query;
    },
  }),
}));

const old = { id: "옛주소", duplicate_of_id: "대표", source_code: "local-welfare", source_id: "WLF00005512",
  title: "수강권", source_url: "공식주소", benefits: "감면", apply_method: "방문", apply_end: "2027-01-01" };
const detail = { ...old, id: "대표", duplicate_of_id: null, source_id: null, serv_id: old.source_id,
  benefits: "연 60만원 이내", apply_method: "방문 시 신청서 제출" };

it("공유 주소와 저장 번호는 그대로 두고 연결된 사업의 금액과 서류를 표시한다", async () => {
  single.mockReset().mockResolvedValueOnce({data:old}).mockResolvedValueOnce({data:detail});
  expect(await readPublicProgram(old.id)).toMatchObject({
    id: old.id, benefits: detail.benefits, apply_method: detail.apply_method,
  });
});

it.each([null, {...detail,serv_id:"WLF00005513"}, {...detail,apply_end:"2027-02-01"},
  {...detail,duplicate_of_id:"연결"}, {...detail,source_url:"다른주소"}])("불일치하면 기존 글을 유지한다", async data => {
  single.mockReset().mockResolvedValueOnce({data:old}).mockResolvedValueOnce({data});
  expect(await readPublicProgram(old.id)).toEqual(old);
});
