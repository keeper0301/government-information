package com.keepioo.app;

// 배너를 제거하는 순간까지 도착한 신호만 구분합니다. 광고 서버의 실패 원인을 추정하지 않습니다.
final class BannerTrace {
    private String pending = "응답전종료";
    private boolean closed;

    void loaded() {
        // 자동 갱신으로 새 광고가 배정되면 다음 노출을 기다립니다.
        if (!closed) pending = "노출전종료";
    }

    // 늦은 신호는 별도 기록으로 보존합니다. 도착 시각만으로 실제 노출 여부를 판단하지 않습니다.
    String impression() {
        if (closed) return "종료후노출";
        pending = null;
        return "노출";
    }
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
