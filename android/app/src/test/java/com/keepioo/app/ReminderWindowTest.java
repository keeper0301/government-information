package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class ReminderWindowTest {
    private final long morning = 1800000000000L;
    private final long midnight = morning + 15 * 60 * 60 * 1000L;

    @Test public void futureKeepsOriginalTime() {
        assertEquals(morning, ReminderWindow.restoreAt(morning, morning - 1));
    }

    @Test public void missedAlarmRecoversBeforeMidnight() {
        assertEquals(morning, ReminderWindow.restoreAt(morning, morning));
        assertEquals(midnight - 1, ReminderWindow.restoreAt(morning, midnight - 1));
    }

    @Test public void neverSayTomorrowOnDeadlineDay() {
        assertEquals(-1, ReminderWindow.restoreAt(morning, midnight));
        assertEquals(-1, ReminderWindow.restoreAt(-1, morning));
    }
    @Test public void staleButtonCannotSchedulePreviousDate() {
        org.junit.Assert.assertFalse(ReminderWindow.canUseDate("2026-12-18", "2026-12-21", false));
        org.junit.Assert.assertFalse(ReminderWindow.canUseDate("2026-12-18", null, false));
        org.junit.Assert.assertFalse(ReminderWindow.canUseDate("2026-12-18", "2026-12-18", true));
        org.junit.Assert.assertFalse(ReminderWindow.canUseDate(null, null, false));
        org.junit.Assert.assertTrue(ReminderWindow.canUseDate("2026-12-18", "2026-12-18", false));
    }
}
