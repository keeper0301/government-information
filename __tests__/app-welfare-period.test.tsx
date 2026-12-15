import { Children, isValidElement } from "react";
import { expect, it, vi } from "vitest";
import WelfareDetailPage from "@/app/welfare/[id]/page";
import { ApplyActionDetail } from "@/components/policy/apply-action-detail";

const sample = vi.hoisted(() => ({
  id: "example", source_code: "bizinfo", title: "전북 수출물류비 지원", description: "",
  apply_start: null, apply_end: null, raw_payload: { reqstBeginEndDe: "2026-12-10 ~ 2026-12-16" },
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => {
  const query = { select: () => query, not: () => query, eq: () => query,
    single: async () => ({ data: sample }) };
  return query;
} }) }));
vi.mock("@/lib/programs", () => ({ calcDday: () => null, getRelatedPrograms: async () => [] }));

it("원자료의 시작일과 마감일을 앱 저장 정보가 있는 상세 화면에 전달한다", async () => {
  const page = await WelfareDetailPage({ params: Promise.resolve({ id: sample.id }) });
  const detail = Children.toArray(page.props.children)
    .flatMap(child => isValidElement<{ children?: React.ReactNode }>(child) ? Children.toArray(child.props.children) : [])
    .find(child => isValidElement(child) && child.type === ApplyActionDetail);
  expect(detail).toMatchObject({ props: { applyStart: "2026-12-10", applyEnd: "2026-12-16" } });
});
