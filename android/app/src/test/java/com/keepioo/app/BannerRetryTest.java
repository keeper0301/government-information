package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class BannerRetryTest {
    @Test public void failureOnlyPausesTheSamePlacement() {
        BannerRetry retry = new BannerRetry();
        assertTrue(retry.allowed(1, 0));
        retry.failed(1, 1200);
        assertFalse(retry.allowed(1, 1201));
        assertFalse(retry.allowed(1, 61199));
        assertTrue(retry.allowed(2, 1201));
        assertTrue(retry.allowed(1, 61200));
    }

    @Test public void anotherFailureStartsANewWait() {
        BannerRetry retry = new BannerRetry();
        retry.failed(1, 0);
        retry.failed(1, 61000);
        assertFalse(retry.allowed(1, 62000));
        assertTrue(retry.allowed(1, 121000));
    }
}
