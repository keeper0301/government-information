import https from "node:https";
import {authorizeCronRequest} from "@/lib/cron-auth";

export const maxDuration = 35;

// 창업 첫 쪽 한 건만 같은 조건으로 조회한다. 실제 추적 값은 읽거나 기록하지 않는다.
async function inspect(url: URL, control: boolean) {
  try {
    return await new Promise<{status:number; baggage:boolean; code?:string; items:number}>((resolve,reject) => {
      const request = https.get(url, {
        signal:AbortSignal.timeout(14000),
        headers: control ? {baggage:"sentry-environment=production,sentry-sampled=false"} : {}
      }, response => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", chunk => { body += chunk; });
        response.on("error",reject);
        response.on("end", () => resolve({
          status: response.statusCode ?? 0,
          baggage: request.hasHeader("baggage"),
          code: body.match(/<returnReasonCode>\s*(\d{1,4})\s*</)?.[1],
          items: (body.match(/<item>/g) ?? []).length
        }));
      });
      request.on("error",reject);
    });
  } catch {
    return {failed:true};
  }
}

export async function POST(request: Request) {
  const denied = authorizeCronRequest(request);
  if (denied) return denied;
  const key = process.env.DATA_GO_KR_API_KEY;
  if (!key) return new Response(null,{status:503});
  const url = new URL("https://apis.data.go.kr/B552735/kisedKstartupService02/getAnnouncementInformation02");
  url.search = new URLSearchParams({serviceKey:key, page:"1", perPage:"1", returnType:"xml",
    "cond[rcrt_prgs_yn::EQ]":"Y"}).toString();
  const standard = await inspect(url,false);
  const control = await inspect(url,true);
  return Response.json({standard,control},{headers:{"Cache-Control":"no-store"}});
}
