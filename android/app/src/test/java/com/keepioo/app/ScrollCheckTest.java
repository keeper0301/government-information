package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class ScrollCheckTest {
    @Test public void manyScrollsNeedOneFinalCheck() {
        ScrollCheck check = new ScrollCheck();
        assertTrue(check.begin());
        for (int i = 0; i < 20; i++) assertFalse(check.begin());
        assertTrue(check.finish());
        assertTrue(check.begin());
        assertFalse(check.finish());
    }

    @Test public void stationaryScreenDoesNotRepeat() {
        ScrollCheck check = new ScrollCheck();
        assertTrue(check.begin());
        assertFalse(check.finish());
    }
}
