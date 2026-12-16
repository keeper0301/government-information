package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class ApplicationStageTest {
    @Test public void onlyUnfinishedApplicationsAllowReminders() {
        for (int stage = 0; stage < 5; stage++)
            assertEquals(stage < 2, ApplicationStage.allowsReminder(stage));
        assertFalse(ApplicationStage.allowsReminder(ApplicationStage.read(-1, true)));
        assertTrue(ApplicationStage.allowsReminder(ApplicationStage.read(-1, false)));
    }

    @Test public void singleDayCalendarDraftEndsOnDeadline() {
        for (String date : new String[]{"2026-12-18", "2026-12-31", "2028-02-29"}) {
            long start = ApplicationStage.calendarDay(date);
            long end = ApplicationStage.calendarDraftEnd(start);
            assertTrue(start >= 0 && end > start);
            assertEquals(date, ApplicationStage.today(end));
            assertEquals(start / 86400000L, end / 86400000L);
        }
    }

    @Test public void oldBackupKeepsBothStates() {
        assertEquals("신청 전", ApplicationStage.LABELS[ApplicationStage.read(-1, false)]);
        assertEquals("신청 완료", ApplicationStage.LABELS[ApplicationStage.read(-1, true)]);
        assertEquals(2, ApplicationStage.read(100, true));
    }

    @Test public void allStagesSurviveRestore() {
        for (int i = 0; i < 5; i++) {
            assertEquals(i, ApplicationStage.read(i, ApplicationStage.applied(i)));
            assertEquals(i >= 2, ApplicationStage.applied(i));
        }
    }

    @Test public void calendarDayUsesUtcAndExpiryUsesKorea() {
        long start = ApplicationStage.calendarDay("2026-12-18");
        assertEquals(0, start % 86400000L);
        assertEquals("2026-12-17", ApplicationStage.today(start - 9 * 3600000L - 1));
        assertEquals("2026-12-18", ApplicationStage.today(start - 9 * 3600000L));
        assertEquals(-1, ApplicationStage.calendarDay("2026-02-29"));
        assertEquals(-1, ApplicationStage.calendarDay(null));
    }
}
