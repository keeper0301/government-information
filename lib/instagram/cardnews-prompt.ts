// ============================================================
// Card news v2 copy prompt + grounding rules
// ============================================================
// Production cards stay deterministic from official article facts.
// This prompt is the contract for any LLM rewrite of card/caption/threads
// copy: official facts only, standalone Korean cards, no photo credits.
// ============================================================

export const CARDNEWS_PHOTO_CREDIT_RE =
  /사진\s*(출처|제공)|photo\s*credit|unsplash|pexels|wikimedia|자료사진|출처\s*[:：]/i;

export const CARDNEWS_V2_SYSTEM_RULES = [
  "공식 출처(정부·지자체·공공기관 원문)에 있는 사실만 사용한다.",
  "원문에 없는 수치·날짜·조건·금액을 추측하거나 만들어 내지 않는다.",
  "각 카드는 그 장만 봐도 의미가 통하는 간결한 한국어로 쓴다.",
  "카드 오버레이, 인스타 캡션, 쓰레드 본문 어디에도 사진 출처·크레딧을 넣지 않는다.",
  "영미권 스톡, 외국 소품, 타 지역 관공서, AI 생성 이미지, 얼굴이 크게 나온 사진, 상점 전화번호가 읽히는 사진은 고르지 않는다.",
  "공식 안내 번호 1350·1357·1533-0100·132가 원문에 있으면 유지한다.",
].join("\n");

export function buildCardnewsCopyPrompt(input: {
  title: string;
  metaDescription: string | null;
  content: string | null;
  category: string | null;
}): string {
  return `너는 keepioo 카드뉴스 v2 편집자다. 아래 공식 정책 글만 보고 7장 카드 카피, 인스타 캡션, 쓰레드 본문을 작성한다.

규칙:
${CARDNEWS_V2_SYSTEM_RULES}
- 카드 구성: 1 cover 훅, 2 metric 핵심 숫자, 3 checklist 대상·조건, 4 point 신청 방법, 5 point 주의사항, 6 저장 요약, 7 outro 저장·공유·@keepioo_official 팔로우.
- 캡션·쓰레드: 한 줄 훅으로 시작 → 짧은 문단을 빈 줄로 분리 → 핵심 사실은 이모지 줄 → 공식 출처 링크는 맨 끝 단독 줄.
- 쓰레드 본문과 답글을 나눌 때 목록·명단을 중간에서 쪼개지 않는다.
- JSON만 출력한다.

소스:
카테고리: ${input.category ?? "정책"}
제목: ${input.title}
요약: ${input.metaDescription ?? ""}
본문:
${(input.content ?? "").slice(0, 6000)}

JSON:
{"cards":[{"headline":"","subline":"","items":[]}],"caption":"","threads":""}`;
}

export function assertNoPhotoCredit(text: string, source: string): void {
  if (CARDNEWS_PHOTO_CREDIT_RE.test(text)) {
    throw new Error(`${source} must not include photo credits`);
  }
}

export function extractGroundedTokens(source: string): Set<string> {
  const tokens = new Set<string>();
  const matches = source.match(/\d[\d,.]*(?:\s*(?:만|천|억))?\s*원?|\d{4}년|\d{1,2}월|\d{1,2}일|1350|1357|1533-0100|132/g) ?? [];
  for (const match of matches) tokens.add(match.replace(/\s+/g, ""));
  return tokens;
}

export function ungroundedFactTokens(copy: string, source: string): string[] {
  const allowed = extractGroundedTokens(source);
  const found = copy.match(/\d[\d,.]*(?:\s*(?:만|천|억))?\s*원|\d{4}년/g) ?? [];
  return found
    .map((item) => item.replace(/\s+/g, ""))
    .filter((item) => item.length >= 2 && ![...allowed].some((token) => token.includes(item) || item.includes(token)));
}
