package com.keepioo.app;

final class ReminderWindow {
    // 조회 중 새 예약이 생겼으면 이전 응답 대신 다음 정기 조회를 기다립니다.
    static boolean sameReservation(long requested, long current) {
        return requested == current;
    }

    // 조회 중 저장 정보가 갱신되거나 새 날짜를 확인할 수 없으면 예약을 보존합니다.
    static boolean changed(String before, String current, String next) {
        return before != null && before.equals(current) && !before.equals(next)
            && (before.isEmpty() || ApplicationStage.calendarDay(before) >= 0)
            && ApplicationStage.calendarDay(next) >= 0;
    }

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
