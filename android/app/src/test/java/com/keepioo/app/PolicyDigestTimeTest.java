package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class PolicyDigestTimeTest {
    // 한국 시간 오전 9시가 세계 표준시 자정입니다.
    private final long nine = ApplicationStage.calendarDay("2026-12-15");

    @Test public void daytimeOnly() {
        assertFalse(PolicyDigestTime.due(nine - 1, 0));
        assertTrue(PolicyDigestTime.due(nine, 0));
        assertTrue(PolicyDigestTime.due(nine + 12 * 3600000L - 1, 0));
        assertFalse(PolicyDigestTime.due(nine + 12 * 3600000L, 0));
    }

    @Test public void atMostOncePerKoreanDay() {
        assertFalse(PolicyDigestTime.due(nine + 3600000, nine));
        assertTrue(PolicyDigestTime.due(nine + 86400000, nine + 3600000));
    }

    @Test public void noBackfillOrDuplicates() {
        assertFalse(PolicyDigestTime.fresh(nine, nine, 0, nine));
        assertFalse(PolicyDigestTime.fresh(nine, nine - 1, nine, nine));
        assertFalse(PolicyDigestTime.fresh(nine, 0, 0, nine));
        assertFalse(PolicyDigestTime.fresh(nine + 1, nine - 1, 0, nine));
        assertFalse(PolicyDigestTime.fresh(nine, nine - 1, 0, nine + 8 * 86400000L));
        assertTrue(PolicyDigestTime.fresh(nine, nine - 1, 0, nine));
    }
    @Test public void invalidResponseMustNotFinishDay() {
        assertFalse(PolicyDigestTime.valid(null, nine, nine));
        assertFalse(PolicyDigestTime.valid("  ", nine, nine));
        assertFalse(PolicyDigestTime.valid("새 공고", nine + 1, nine));
        assertFalse(PolicyDigestTime.valid("새 공고", 0, nine));
        assertTrue(PolicyDigestTime.valid("새 공고", nine, nine));
    }
}
