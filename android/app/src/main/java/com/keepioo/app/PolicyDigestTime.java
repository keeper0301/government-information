package com.keepioo.app;

import java.util.Calendar;
import java.util.TimeZone;

final class PolicyDigestTime {
    // 절전 모드 때문에 실행이 늦어져도 야간에는 알림을 보내지 않습니다.
    static boolean due(long now, long lastCheck) {
        Calendar local = Calendar.getInstance(TimeZone.getTimeZone("Asia/Seoul"));
        local.setTimeInMillis(now);
        int hour = local.get(Calendar.HOUR_OF_DAY);
        return hour >= 9 && hour < 21 && !ApplicationStage.today(now).equals(ApplicationStage.today(lastCheck));
    }

    // 제목이나 등록 시각이 잘못되면 하루 검사를 끝내지 않고 다음 예약 때 다시 확인합니다.
    static boolean valid(Object title, long created, long now) {
        return title instanceof String && !((String) title).trim().isEmpty() && created > 0 && created <= now;
    }

    static boolean fresh(long created, long enabled, long lastSent, long now) {
        return enabled > 0 && created > Math.max(enabled, lastSent)
            && created <= now && now - created <= 7L * 86400000;
    }
}
