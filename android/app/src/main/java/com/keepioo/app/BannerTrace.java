package com.keepioo.app;

// 배너를 제거하는 순간까지 도착한 신호만 구분합니다. 광고 서버의 실패 원인을 추정하지 않습니다.
final class BannerTrace {
    private String pending = "응답전종료";
    private boolean closed;

    void loaded() {
        // 자동 갱신으로 새 광고가 배정되면 다음 노출을 기다립니다.
        if (!closed) pending = "노출전종료";
    }

    void impression() { pending = null; }
    boolean failed() {
        if (closed) return false;
        pending = null;
        return true;
    }

    String finish() {
        if (closed) return null;
        closed = true;
        return pending;
    }
}
