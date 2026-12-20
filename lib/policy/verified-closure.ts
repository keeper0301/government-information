// 2026년 12월 20일 기업마당의 조기마감 사유를 직접 확인한 공고만 적용합니다.
// 날짜가 같은 재공고나 제목이 같은 다른 모집은 제외합니다.
const closed = new Map([
  ["d54ff922-f26b-44e1-bd61-36b5337d0d74", "PBLN_000000000122526"],
  ["28fb5584-4ae7-4a95-8d68-5550588c10e3", "PBLN_000000000123797"],
  ["3c84ed08-34b1-4883-9735-f11722f74c83", "PBLN_000000000123983"],
]);

export function verifiedClosure(id: string, source?: string | null, code?: string | null) {
  return source === "bizinfo" && !!code && closed.get(id.toLowerCase()) === code;
}
