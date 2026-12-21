import { get } from "node:https";
import { authorizeCronRequest } from "@/lib/cron-auth";

export const maxDuration = 45;

// 주소와 조회 조건은 고정한다. 응답 원문과 인증 정보는 반환하지 않는다.
async function check(url: URL, native: boolean) {
  const started = Date.now();
  const signal = AbortSignal.timeout(35000);
  try {
    const [status, body] = native
      ? await new Promise<[number, string]>((resolve, reject) => {
          get(url, { signal }, response => {
            let data = "";
            response.setEncoding("utf8");
            response.on("data", chunk => { data += chunk; });
            response.on("error", reject);
            response.on("end", () => resolve([response.statusCode ?? 0, data]));
          }).on("error", reject);
        })
      : await fetch(url, { signal, cache:"no-store", redirect:"error" })
          .then(async response => [response.status, await response.text()] as const);
    const code = body.match(/<(?:returnReasonCode|resultCode)>\s*(\d{1,4})\s*</)?.[1];
    return { status, code, ms: Date.now() - started,
      invalid: body.includes("INVALID_REQUEST_PARAMETER"),
      timeout: body.includes("TIMEOUT") || body.includes("TIME_OUT"),
      items: (body.match(/<item>/g) ?? []).length };
  } catch {
    return { failed:true, timeout:signal.aborted, ms:Date.now() - started };
  }
}

export async function POST(request: Request) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;
  const key = process.env.DATA_GO_KR_API_KEY;
  const mode = request.headers.get("x-portal-mode");
  if (!key || (mode !== "fetch" && mode !== "native")) return new Response(null,{status:400});
  const startup = new URL("https://apis.data.go.kr/B552735/kisedKstartupService02/getAnnouncementInformation02");
  startup.search = new URLSearchParams({serviceKey:key, page:"1", perPage:"100", returnType:"xml",
    "cond[rcrt_prgs_yn::EQ]":"Y"}).toString();
  const loan = new URL("https://apis.data.go.kr/B553701/LoanProductSearchingInfo/LoanProductSearchingInfo/getLoanProductSearchingInfo");
  loan.search = new URLSearchParams({serviceKey:key, pageNo:"1", numOfRows:"100"}).toString();
  const [kstartup, kinfa] = await Promise.all([startup, loan].map(url => check(url, mode === "native")));
  return Response.json({ kstartup, kinfa, cleanKey:key.trim() === key && /^[a-f0-9]{64}$/i.test(key) },
    { headers: { "Cache-Control":"no-store" } });
}
