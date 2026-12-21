import type { Collector } from "./index";
import bizinfo from "./bizinfo";

// 고용24와 구분한다. 기업마당 인력 공고만 원래 출처와 번호 그대로 누락분을 확인한다.
const collector: Collector = {
  sourceCode: "employment",
  label: "기업마당 인력 지원사업 보완",
  enabled: () => bizinfo.enabled(),
  async *fetch() {
    try {
      for await (const item of bizinfo.fetch({ lastFetchedAt: null })) {
        if (item.category === "인력") yield item;
      }
    } catch (error) {
      if (error instanceof Error && error.message === "요청 한도 오류 429") throw error;
      throw new Error("기업마당 인력 공고 조회 실패");
    }
  },
};

export default collector;
