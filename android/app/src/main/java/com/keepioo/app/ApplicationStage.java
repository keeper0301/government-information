package com.keepioo.app;

import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.TimeZone;

final class ApplicationStage {
    static final String[] LABELS = {"신청 전", "준비 중", "신청 완료", "심사 중", "선정 완료"};

    // 이전 앱은 신청 여부만 기록했습니다. 새 단계가 없을 때 그 값을 사용합니다.
    static int read(int stage, boolean applied) {
        if (stage >= 0 && stage < LABELS.length) return stage;
        return applied ? 2 : 0;
    }

    static boolean applied(int stage) {
        return stage >= 2 && stage < LABELS.length;
    }

    // 신청 전과 준비 중인 정책만 마감 알림을 사용합니다.
    static boolean allowsReminder(int stage) {
        return stage == 0 || stage == 1;
    }

    static String today(long now) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Seoul"));
        return format.format(new java.util.Date(now));
    }

    // 종일 일정 입력창에서 삼성 달력은 다음 날 자정을 다음 날짜로 표시합니다.
    // 구글 달력도 종료값이 필요하므로 같은 날 세계 표준시 정오를 전달합니다.
    static long calendarDraftEnd(long start) {
        return start + 12 * 60 * 60 * 1000L;
    }

    // 안드로이드 종일 일정은 세계 표준시 자정 기준입니다.
    static long calendarDay(String date) {
        if (date == null || !date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) return -1;
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        format.setLenient(false);
        java.util.Date day = format.parse(date, new java.text.ParsePosition(0));
        return day == null ? -1 : day.getTime();
    }
}
