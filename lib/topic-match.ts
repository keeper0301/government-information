// ============================================================
// Topic keyword boundaries — compound nouns must not trip shorter rules
// ============================================================
// "전세버스" is a charter bus, not housing 전세. Highway Hipass stills
// belong to toll/highway topics, not every title that contains 버스.
// ============================================================

const CHARTER_BUS_RE = /전세버스/g;

export function withoutCharterBus(text: string): string {
  return text.replace(CHARTER_BUS_RE, " ");
}

export function matchesHousingTopic(text: string): boolean {
  const haystack = withoutCharterBus(text);
  return /주거|월세|전세|전월세|임대|보증금|무주택|아파트|주택/.test(haystack);
}

export function matchesHousingHook(text: string): boolean {
  const haystack = withoutCharterBus(text);
  return /주거|월세|전세|임대|보증금|무주택/.test(haystack);
}

export function matchesHighwayTollTopic(text: string): boolean {
  return /하이패스|고속도로|통행료|요금소/.test(text);
}

export function matchesBusTransitTopic(text: string): boolean {
  return /전세버스|시내버스|마을버스|광역버스|버스요금|대중교통|지하철|(?:^|[^가-힣])버스/.test(text)
    || /버스/.test(text);
}

export function matchesTransportTopic(text: string): boolean {
  return matchesHighwayTollTopic(text) || matchesBusTransitTopic(text) || /교통|도로/.test(text);
}
