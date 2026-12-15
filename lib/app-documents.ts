// 검수한 안내가 있으면 우선하고, 없을 때만 공고의 제출 서류 항목을 사용합니다.
export function appDocuments(sections: readonly { label: string; text: string }[] | undefined, raw: string | null) {
  const reviewed = sections?.filter(s => /서류|제출자료|증빙/.test(s.label)).map(s => s.text).join("\n").trim();
  const text = reviewed || raw?.trim();
  if (!text || /<[^>]+>|https?:\/\/|^(없음|해당\s*없음|별도\s*없음|공고문?\s*참조|미정|[-.]+)$/i.test(text)) return [];
  // 괄호 속 예외나 선택 가능한 서류를 필수 항목 여러 개로 나누지 않습니다.
  const lines = [...new Set(text.split(/\r?\n/).map(s => s.trim().replace(/^[-•]\s+/, "")).filter(Boolean))];
  if (lines.length > 12 || lines.some(line => line.length > 240)) return ["서류 안내가 길어 원문 전체 확인 필요"];
  return lines;
}
