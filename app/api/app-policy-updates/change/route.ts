import { createHash } from "node:crypto";
import { createPublicClient } from "@/lib/supabase/public";
import { legacyPeriod } from "@/lib/app-policy-period";

// 연락처와 조회수는 제외하고 내용이 바뀌었는지 비교할 값만 돌려줍니다.
function stamp(...values: unknown[]) {
  const fields = values.map(value => String(value ?? "").replace(/\s+/g, " ").trim());
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const match = /^\/(welfare|loan)\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.exec(path);
  if (!match) return new Response(null, { status: 400 });
  const loan = match[1].toLowerCase() === "loan";
  try {
    const fields = "apply_start,apply_end,target,eligibility,required_documents,";
    const { data, error } = await createPublicClient().from(loan ? "loan_programs" : "welfare_programs")
      .select(fields + (loan ? "loan_amount,interest_rate" :
        "benefits,selection_criteria,source_code,primary_period:raw_payload->>reqstDt,period:raw_payload->>reqstBeginEndDe")).eq("id", match[2])
      .not("is_hidden", "is", true).is("duplicate_of_id", null).maybeSingle();
    if (error) throw new Error("공고 조회 실패");
    if (!data) return new Response(null, { status: 404 });
    const row = data as unknown as Record<string, string | null>;
    const dates = !loan && row.apply_start === null && row.apply_end === null
      ? legacyPeriod(row.source_code, row.primary_period, row.period) ?? row : row;
    return Response.json({
      // 시작일 변경만으로 마감 알림을 취소하지 않도록 공개 마감일을 따로 보냅니다.
      deadline: dates.apply_end || null,
      schedule: stamp(dates.apply_start, dates.apply_end),
      amount: loan ? stamp(row.loan_amount, row.interest_rate) : stamp(row.benefits),
      conditions: stamp(row.target, row.eligibility, row.selection_criteria, row.required_documents),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch { return new Response(null, { status: 503 }); }
}
