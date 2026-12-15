package com.keepioo.app;

final class ReminderWindow {
    // 권한을 확인하는 사이에 일정이 바뀌면 이전 날짜로 예약하지 않습니다.
    static boolean canUseDate(String requested, String current, boolean closed) {
        return requested != null && requested.equals(current) && !closed;
    }

    // 한국 시간 전날 오전 9시부터 자정 직전까지만 '내일 마감'이 유효합니다.
    static long restoreAt(long morning, long now) {
        if (morning < 0 || now >= morning + 15 * 60 * 60 * 1000L) return -1;
        return Math.max(morning, now);
    }
}
