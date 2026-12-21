import { createAdminClient } from "@/lib/supabase/admin";
import { portalRequest } from "./portal-request";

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
  const page = new URL(url).searchParams.get("pageNo");
  const position = page && /^\d{1,6}$/.test(page) ? page + "쪽" : "쪽수 미상";
  for (let attempt = 1; ; attempt++) {
    const result = await requestPage(url, position, attempt);
    if (result !== null) return result;
    // 저장 작업은 반복하지 않고 일시 장애가 발생한 목록만 다시 읽는다.
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

async function requestPage(url: string, position: string, attempt: number) {
  await budget("reserve");
  const response = await portalRequest(url, {
    cache: "no-store", signal: AbortSignal.timeout(20000), redirect: "error",
  }).catch(() => { throw new Error("지자체 복지 목록 연결 실패"); });
  const xml = await response.text().catch(() => { throw new Error("지자체 복지 목록 읽기 실패 " + position); });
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
    // 거절·한도·대기 지시에는 재요청하지 않는다. 원문이나 인증 주소는 로그에 남기지 않는다.
    const unregistered = xml.includes("SERVICE_KEY_IS_NOT_REGISTERED_ERROR");
    const temporary = [502, 503, 504].includes(response.status) && !code && !unregistered &&
      !response.headers.has("retry-after") && /^(?:50[234] )?(?:Bad Gateway|Service Unavailable|Gateway Time-?out)?$/i.test(xml.trim());
    if (attempt === 1 && temporary) return null;
    // 코드만으로 원인을 단정하지 않고 포털이 명시한 오류 이름만 번역한다.
    const hint = code === "10" && xml.includes("INVALID_REQUEST_PARAMETER_ERROR") ? ", 요청 변수 오류" : "";
    const reason = code && code.length <= 4 ? "포털 코드 " + code + hint :
      unregistered ? "인증키 미등록" : temporary ? "일시 장애 재시도 가능" : "포털 코드 없음";
    throw new Error(`지자체 복지 목록 응답 오류 ${response.status} (${position}, ${reason})`);
  }
  return xml;
}
