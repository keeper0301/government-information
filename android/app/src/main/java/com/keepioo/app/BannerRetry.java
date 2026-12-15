package com.keepioo.app;

import java.util.HashMap;
import java.util.Map;

// 같은 배너가 실패한 직후 화면을 오가도 자동으로 연속 요청하지 않습니다.
final class BannerRetry {
    private final Map<Integer, Long> nextRequest = new HashMap<>();

    boolean allowed(int placement, long now) {
        return now >= nextRequest.getOrDefault(placement, 0L);
    }

    void failed(int placement, long now) {
        nextRequest.put(placement, now + 60_000L);
    }
}
