package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class ReminderWindowTest {
    private final long morning = 1800000000000L;
    private final long midnight = morning + 15 * 60 * 60 * 1000L;

    @Test public void fillOnlyUnchangedEmptyDeadline() {
        String next = "2026-12-16";
        org.junit.Assert.assertTrue(ReminderWindow.changed("", "", next));
        org.junit.Assert.assertFalse(ReminderWindow.changed("", "2026-12-20", next));
        org.junit.Assert.assertFalse(ReminderWindow.changed("", "", "2026-02-30"));
        org.junit.Assert.assertFalse(ReminderWindow.changed("미정", "미정", next));
    }

    @Test public void sameDateNewReservationRejectsOldResponse() {
        org.junit.Assert.assertTrue(ReminderWindow.sameReservation(0L, 0L));
        org.junit.Assert.assertTrue(ReminderWindow.sameReservation(41L, 41L));
        org.junit.Assert.assertFalse(ReminderWindow.sameReservation(41L, 42L));
        org.junit.Assert.assertFalse(ReminderWindow.sameReservation(0L, 42L));
    }

    @Test public void onlyVerifiedChangesReplaceTheSameSavedDate() {
        String old = "2026-12-18";
        org.junit.Assert.assertTrue(ReminderWindow.changed(old, old, "2026-12-21"));
        org.junit.Assert.assertFalse(ReminderWindow.changed(old, old, old));
        org.junit.Assert.assertFalse(ReminderWindow.changed(old, old, null));
        org.junit.Assert.assertFalse(ReminderWindow.changed(old, old, "2026-02-30"));
        org.junit.Assert.assertFalse(ReminderWindow.changed(old, "2026-12-19", "2026-12-21"));
        org.junit.Assert.assertFalse(ReminderWindow.changed(null, null, "2026-12-21"));
    }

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
