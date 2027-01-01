// 정책 탐색만 독립적으로 제어합니다. 광고 게재와 검색 등록 설정은 그대로 둡니다.
export const POLICY_DIRECTORY_ENABLED = process.env.NEXT_PUBLIC_POLICY_DIRECTORY !== "off";

export const POLICY_REGIONS = [
  "전국", "서울", "경기", "인천", "강원", "충북", "충남", "세종", "대전",
  "전북", "전남광주통합특별시", "경북", "경남", "대구", "울산", "부산", "제주",
];
