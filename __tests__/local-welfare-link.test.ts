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

const notice = { ...old, source_code:"bizinfo", source_id:"PBLN_123", duplicate_of_id:null,
  apply_method:null, raw_payload:{pblancId:"PBLN_123",reqstMthPapersCn:"방문, 이메일, 팩스 접수"} };
it("기업마당 신청 안내만 보완하고 기존 주소와 기한을 지킨다", async () => {
  single.mockReset().mockResolvedValueOnce({data:notice});
  expect(await readPublicProgram(notice.id)).toEqual({...notice,apply_method:"방문, 이메일, 팩스 접수"});
});
it.each([{apply_method:"직접 검수"}, {source_id:"다른 공고"}, {policy_guidance:{status:"approved"}},
  {raw_payload:{pblancId:"PBLN_123",reqstMthPapersCn:{}}}])("기존 검수값과 불일치 원자료 보호 %j", async extra => {
  const data={...notice,...extra};
  single.mockReset().mockResolvedValueOnce({data});
  expect(await readPublicProgram(data.id)).toEqual(data);
});
