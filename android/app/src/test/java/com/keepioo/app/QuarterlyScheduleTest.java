package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.*;
import static com.keepioo.app.QuarterlySchedule.*;

public class QuarterlyScheduleTest {
    private final long start = ApplicationStage.calendarDay("2027-03-01");
    private final long end = ApplicationStage.calendarDay("2027-03-30");
    private final long next = ApplicationStage.calendarDay("2027-06-01");
    private final String dates = "2027-03-01,2027-03-31,2027-06-01,2027-06-30";

    @Test public void koreaNineAndDayBefore() {
        assertEquals(start, upcoming(dates, start - 1, 0, "", "").time());
        assertEquals(end, upcoming(dates, start, start, "", "").time());
        assertEquals(next, upcoming(dates, end, end, "", "").time());
        assertEquals("2027-03-01", ApplicationStage.today(start));
    }

    @Test public void appliedOnlySuppressesOnePeriod() {
        assertEquals(next, upcoming(dates, start + 1, start, "2027-03-05", "").time());
        assertEquals("2027-06-30", upcoming(dates, next, next, "2027-03-05", "").deadline());
        assertEquals(end, upcoming(dates, start, start, "2026-12-27", "").time());
    }

    @Test public void skipExistingOneTimeAndReenableAfterCancellation() {
        assertEquals(next, upcoming(dates, start, start, "", "2027-03-31").time());
        assertEquals(end, upcoming(dates, start, start, "", "").time());
    }

    @Test public void lateOnlyOnTheSameKoreanDay() {
        assertEquals(start, upcoming(dates, start + 15 * 3600000 - 1, 0, "", "").time());
        assertEquals(end, upcoming(dates, start + 15 * 3600000, 0, "", "").time());
        assertEquals(end, upcoming(dates, start + 1, start + 1, "", "").time());
    }

    @Test public void rejectDamagedOverlappingOrUnverifiedDates() {
        for (String value : new String[]{"", "2027-02-30,2027-03-31", "2027-06-30,2027-06-01",
            "2027-03-01,2027-03-31,2027-03-10,2027-04-10", "2028-03-01,2028-03-31"})
            assertNull(upcoming(value, start - 1, 0, "", ""));
    }

    @Test public void novemberIsFinal() {
        assertNull(upcoming("2027-11-01,2027-11-30", ApplicationStage.calendarDay("2027-12-01"), 0, "", ""));
    }

    @Test public void staleOrCancelledReservationCannotDeliver() {
        assertFalse(matches("", ""));
        assertFalse(matches("old", "new"));
        assertTrue(matches("same", "same"));
    }

    @Test public void lastSelectionWinsEvenWhenBothRequestsFinishLate() {
        var selection = new Selection();
        long first = selection.begin();
        long second = selection.begin();
        assertFalse(selection.current(first));
        assertTrue(selection.current(second));
        selection.invalidate();
        assertFalse(selection.current(second));
    }

    @Test public void showNextPeriodInsteadOfExpiredFirstDeadline() {
        assertEquals("다음 접수 2027-06-01 ~ 2027-06-30", summary(dates, "2027-04-01"));
        assertEquals("접수 중 2027-06-01 ~ 2027-06-30", summary(dates, "2027-06-30"));
        assertNull(summary(dates, "2027-07-01"));
    }

    @Test public void bothSavedLinksAreOneProgram() {
        assertTrue(supported(MAIN));
        assertTrue(supported(OLD));
        assertFalse(supported(MAIN + "0"));
    }
}
