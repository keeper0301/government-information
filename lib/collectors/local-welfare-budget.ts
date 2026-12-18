import { createAdminClient } from "@/lib/supabase/admin";

async function budget(action: "reserve" | "daily" | "cooldown", seconds = 60) {
  // 현재 목록 한도 10만 건 중 1만 건은 수동 확인 등을 위해 남긴다.
  const limit = Number(process.env.LOCAL_WELFARE_DAILY_LIMIT ?? 90_000);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100_000) throw new Error("일일 요청 한도 설정 오류");
  const { data, error } = await createAdminClient().rpc("local_welfare_request", {
    action_name: action, daily_limit: limit, wait_seconds: seconds,
  });
  if (error || !data) throw new Error("요청량 저장소 확인 실패");
  if (data === "daily") throw new Error("공공데이터 일일 요청 한도 도달");
  if (data === "cooldown") throw new Error("공공데이터 일시 제한으로 대기");
  if (data !== "ok" || action !== "reserve") throw new Error("요청량 처리 결과 오류");
}

function delay(header: string | null) {
  if (!header) return 60;
  const seconds = /^\d+$/.test(header) ? Number(header) : (Date.parse(header) - Date.now()) / 1000;
  return Number.isFinite(seconds) ? Math.max(1, Math.min(86400, Math.ceil(seconds))) : 60;
}

export async function fetchLocalWelfarePage(url: string) {
  await budget("reserve");
  // 공통 재시도를 거치지 않아 각 요청이 반드시 한 번만 집계된다.
  const response = await fetch(url, {
    cache: "no-store", signal: AbortSignal.timeout(20000), redirect: "error",
  }).catch(() => { throw new Error("지자체 복지 목록 연결 실패"); });
  const xml = await response.text();
  const code = xml.match(/<(?:returnReasonCode|resultCode)>\s*(\d+)\s*</)?.[1];
  // 공공데이터포털은 정상 응답 형식 안에도 제한 사유를 반환한다.
  if (code === "22" || xml.includes("LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR")) {
    await budget("daily");
  }
  if (response.status === 429 || code === "23" ||
      xml.includes("LIMITED_NUMBER_OF_SERVICE_REQUESTS_PER_SECOND_EXCEEDS_ERROR")) {
    await budget("cooldown", delay(response.headers.get("retry-after")));
  }
  if (!response.ok || (code && Number(code) !== 0) || /<errMsg>/.test(xml) ||
      !/<(?:totalCount|servList)>/.test(xml)) {
    throw new Error("지자체 복지 목록 응답 오류 " + response.status);
  }
  return xml;
}
