package com.keepioo.app;

// 포천시 공고 807649의 기존 주소와 대표 주소는 하나의 알림 설정을 공유합니다.
final class QuarterlySchedule {
    static final String OLD = "https://www.keepioo.com/welfare/665d9d95-83fa-4605-9ce5-5a039073f857";
    static final String MAIN = "https://www.keepioo.com/welfare/f8a186dc-6972-4dd8-bfe6-b6d3f2567acb";
    private static final String[] VERIFIED = {
        "2027-03-01,2027-03-31", "2027-06-01,2027-06-30",
        "2027-09-01,2027-09-30", "2027-11-01,2027-11-30"
    };
    private static final long DAY = 86400000L;

    static boolean supported(String link) {
        return OLD.equals(link) || MAIN.equals(link);
    }

    // 두 종류의 알림이 같은 주소를 쓰면 조회는 한 번만 하고 선택 당시의 비교값을 유지합니다.
    static java.util.Map<String, String> targets(java.util.Map<String, ?> watches, String link) {
        var targets = new java.util.LinkedHashMap<String, String>();
        if (supported(link)) targets.put(link, null);
        watches.forEach((address, value) -> {
            if (value instanceof String before) targets.put(address, before);
        });
        return targets;
    }

    static boolean matches(String requested, String active) {
        return requested != null && !requested.isEmpty() && requested.equals(active);
    }

    record Event(long time, String deadline, boolean opening) {}

    // 설정 화면의 마지막 선택만 유효합니다. 모든 변경은 화면 스레드에서 처리합니다.
    static final class Selection {
        private long revision;
        long begin() { return ++revision; }
        boolean current(long request) { return revision == request; }
        void invalidate() { revision++; }
    }

    static String summary(String dates, String today) {
        if (!valid(dates)) return null;
        String[] fields = dates.split(",");
        for (int i = 0; i < fields.length; i += 2) {
            if (today.compareTo(fields[i + 1]) > 0) continue;
            String status = today.compareTo(fields[i]) < 0 ? "다음 접수 " : "접수 중 ";
            return status + fields[i] + " ~ " + fields[i + 1];
        }
        return null;
    }

    // 서버가 보낸 현재·다음 접수만 허용합니다. 날짜가 어긋나거나 순서가 틀리면 예약하지 않습니다.
    static boolean valid(String dates) {
        for (int i = 0; i < VERIFIED.length; i++) {
            if (VERIFIED[i].equals(dates)) return true;
            if (i > 0 && (VERIFIED[i - 1] + "," + VERIFIED[i]).equals(dates)) return true;
        }
        return false;
    }

    // 한국 오전 9시는 세계 표준시 자정입니다. 재부팅으로 지연된 경우 당일에만 보냅니다.
    static Event upcoming(String dates, long now, long through, String applied, String oneTime) {
        if (!valid(dates)) return null;
        String[] fields = dates.split(",");
        long earliest = Math.max(through + 1, ApplicationStage.calendarDay(ApplicationStage.today(now)));
        for (int i = 0; i < fields.length; i += 2) {
            String start = fields[i], end = fields[i + 1];
            long opening = ApplicationStage.calendarDay(start);
            if (opening >= earliest) return new Event(opening, end, true);
            long closing = ApplicationStage.calendarDay(end) - DAY;
            boolean done = applied.compareTo(start) >= 0 && applied.compareTo(end) <= 0;
            if (closing >= earliest && !done && !end.equals(oneTime)) return new Event(closing, end, false);
        }
        return null;
    }
}
