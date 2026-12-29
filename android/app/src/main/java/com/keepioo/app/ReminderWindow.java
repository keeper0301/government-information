package com.keepioo.app;

final class ReminderWindow {
    // 변경 알림을 사용하지 않는 기기도 업데이트·재부팅·발송 때 확인합니다.
    // 공식 조기 마감을 확인한 세 주소의 옛 예정일에만 적용합니다.
    static boolean verifiedClosure(String address, String date) {
        if (!"2026-12-31".equals(date) || address == null) return false;
        return address.equalsIgnoreCase("https://www.keepioo.com/welfare/d54ff922-f26b-44e1-bd61-36b5337d0d74")
            || address.equalsIgnoreCase("https://www.keepioo.com/welfare/28fb5584-4ae7-4a95-8d68-5550588c10e3")
            || address.equalsIgnoreCase("https://www.keepioo.com/welfare/3c84ed08-34b1-4883-9735-f11722f74c83");
    }

    // 저장함과 위젯이 같은 한국 날짜 기준을 사용합니다.
    static boolean closed(String address, String date, boolean marked, String today) {
        return marked || verifiedClosure(address, date)
            || (ApplicationStage.calendarDay(date) >= 0 && date.compareTo(today) < 0);
    }

    // 한국 날짜가 같은 마감 시각만 사용합니다. 이전 회차 시각은 무시합니다.
    static boolean validTime(String date, long cutoff) {
        return cutoff > 0 && ApplicationStage.today(cutoff).equals(date);
    }

    // 명시적으로 비운 시각만 해제합니다. 구버전 응답과 잘못된 값은 기존 시각을 보존합니다.
    static boolean replaceTime(String date, long current, long next) {
        return next != current && (next == 0 || validTime(date, next));
    }

    static boolean timedOut(String date, long cutoff, long now) {
        return now >= cutoff && validTime(date, cutoff);
    }

    // 조회 중 새 예약이 생겼으면 이전 응답 대신 다음 정기 조회를 기다립니다.
    static boolean sameReservation(long requested, long current) {
        return requested == current;
    }

    // 조회 중 저장 정보가 갱신되거나 새 날짜를 확인할 수 없으면 예약을 보존합니다.
    static boolean canRefresh(String before, String current, String next, boolean unchanged, boolean reserved) {
        // 실제 빈 값만 보완하고 손상된 문자열이나 기존 알림은 그대로 둡니다.
        String old = before == null ? "" : before;
        return unchanged && (!old.isEmpty() || !reserved)
            && changed(old, current == null ? "" : current, next);
    }

    enum Action { KEEP, MOVE, CANCEL }
    // 날짜를 못 읽은 경우와 확정된 마감을 구별합니다.
    static Action action(String enabled, String date, boolean closed) {
        if (enabled == null) return Action.KEEP;
        if (closed) return Action.CANCEL;
        if (ApplicationStage.calendarDay(date) < 0 || enabled.equals(date)) return Action.KEEP;
        return Action.MOVE;
    }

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
