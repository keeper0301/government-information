package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class ReminderWindowTest {
    @Test public void sameDayCutoff() {
        String day = "2027-01-07";
        long cutoff = ApplicationStage.calendarDay(day) + 8 * 3600000L;
        assertEquals(false, ReminderWindow.timedOut(day, cutoff, cutoff - 1));
        assertEquals(true, ReminderWindow.timedOut(day, cutoff, cutoff));
        assertEquals(false, ReminderWindow.timedOut(day, 0, cutoff));
        assertEquals(false, ReminderWindow.timedOut(day, cutoff - 86400000L, cutoff));
        assertEquals(false, ReminderWindow.timedOut(null, cutoff, cutoff));
        assertEquals(true, ReminderWindow.replaceTime(day, cutoff, 0));
        assertEquals(false, ReminderWindow.replaceTime(day, cutoff, -1));
        assertEquals(false, ReminderWindow.replaceTime(day, cutoff, cutoff + 86400000L));
        assertEquals(true, ReminderWindow.replaceTime(day, cutoff, cutoff + 3600000L));
    }

    @Test public void missingDateIsDifferentFromDamagedText() {
        String next = "2026-12-24";
        assertEquals(true, ReminderWindow.canRefresh("", "", next, true, false));
        assertEquals(true, ReminderWindow.canRefresh(null, null, next, true, false));
        assertEquals(false, ReminderWindow.canRefresh("null", "null", next, true, false));
        assertEquals(false, ReminderWindow.canRefresh(null, null, next, true, true));
        assertEquals(false, ReminderWindow.canRefresh(null, null, next, false, false));
        assertEquals(false, ReminderWindow.canRefresh("2026-12-23", "2026-12-23", next, false, true));
    }

    @Test public void keepMissingAndMoveOnlyAnExistingReminder() {
        String old = "2026-12-28", next = "2026-12-29";
        assertEquals(ReminderWindow.Action.KEEP, ReminderWindow.action(old, null, false));
        assertEquals(ReminderWindow.Action.KEEP, ReminderWindow.action(old, "2026-02-30", false));
        assertEquals(ReminderWindow.Action.KEEP, ReminderWindow.action(null, next, false));
        assertEquals(ReminderWindow.Action.KEEP, ReminderWindow.action(old, old, false));
        assertEquals(ReminderWindow.Action.CANCEL, ReminderWindow.action(old, null, true));
        assertEquals(ReminderWindow.Action.MOVE, ReminderWindow.action(old, next, false));
    }

    @Test public void verifiedClosureOnly() {
        String link = "https://www.keepioo.com/welfare/d54ff922-f26b-44e1-bd61-36b5337d0d74";
        assertEquals(true, ReminderWindow.verifiedClosure(link, "2026-12-31"));
        assertEquals(true, ReminderWindow.verifiedClosure(
            "https://www.keepioo.com/welfare/28fb5584-4ae7-4a95-8d68-5550588c10e3", "2026-12-31"));
        assertEquals(true, ReminderWindow.verifiedClosure(
            "https://www.keepioo.com/welfare/3c84ed08-34b1-4883-9735-f11722f74c83", "2026-12-31"));
        assertEquals(false, ReminderWindow.verifiedClosure(
            "https://www.keepioo.com/welfare/8b9e4bbf-80c0-46fa-92af-c83ec227d9f8", "2026-12-31"));
        assertEquals(false, ReminderWindow.verifiedClosure(link, "2027-12-31"));
        assertEquals(false, ReminderWindow.verifiedClosure(link.replace("welfare", "loan"), "2026-12-31"));
    }

    @Test public void staleShelfUsesVerifiedClosingDate() {
        String link = "https://www.keepioo.com/welfare/d54ff922-f26b-44e1-bd61-36b5337d0d74";
        String today = "2026-12-20";
        assertEquals(true, ReminderWindow.closed(link, "2026-12-31", false, today));
        assertEquals(false, ReminderWindow.closed(link, "2027-12-31", false, today));
        assertEquals(false, ReminderWindow.closed(link, today, false, today));
        assertEquals(true, ReminderWindow.closed(link, "2026-12-19", false, today));
        assertEquals(true, ReminderWindow.closed(link, "", true, today));
        assertEquals(false, ReminderWindow.closed(link, "", false, today));
    }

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
