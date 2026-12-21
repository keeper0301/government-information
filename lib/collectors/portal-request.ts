// 운영 환경의 공공데이터포털 요청만 웹 프레임워크의 공통 통신 처리에서 분리한다.
// 요청 주소는 재조립하지 않는다. 인증키 인코딩과 대소문자가 달라지는 것을 막는다.
export async function portalRequest(url: string, options: {
  signal: AbortSignal;
  headers?: Record<string, string>;
  redirect?: "error";
  cache: "no-store";
}): Promise<Response> {
  if (process.env.VERCEL !== "1" || new URL(url).origin !== "https://apis.data.go.kr") {
    return fetch(url, options);
  }
  const { fetch: direct } = await import("undici");
  const result = await direct(url, {
    signal: options.signal,
    redirect: "error",
    headers: {
      "User-Agent": "Mozilla/5.0 keepioo-bot (+https://www.keepioo.com)",
      ...options.headers,
    },
  });
  // 기존 통신 도구와 응답의 형식이 같아 상위 계층의 한도·오류 검사를 그대로 사용한다.
  return result as unknown as Response;
}
