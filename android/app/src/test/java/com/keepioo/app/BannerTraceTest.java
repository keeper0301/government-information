package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class BannerTraceTest {
    @Test public void beforeResponse() {
        BannerTrace trace = new BannerTrace();
        assertEquals("응답전종료", trace.finish());
        assertFalse(trace.failed());
        assertNull(trace.finish());
    }

    @Test public void afterLoad() {
        BannerTrace trace = new BannerTrace();
        trace.loaded();
        assertEquals("노출전종료", trace.finish());
    }

    @Test public void failureAlreadyCounted() {
        BannerTrace trace = new BannerTrace();
        trace.failed();
        assertNull(trace.finish());
    }

    @Test public void impressionAndRefresh() {
        BannerTrace trace = new BannerTrace();
        trace.loaded();
        trace.impression();
        assertNull(trace.finish());
        trace.loaded();
        assertNull(trace.finish());
    }

    @Test public void refreshedAdStillWaiting() {
        BannerTrace trace = new BannerTrace();
        trace.loaded();
        trace.impression();
        trace.loaded();
        assertEquals("노출전종료", trace.finish());
    }
}
