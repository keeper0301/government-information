package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class ReadingGateTest {
    @Test public void keepsProgressWhileWaiting() {
        ReadingGate gate = new ReadingGate();
        assertFalse(gate.consume("a", true));
        assertFalse(gate.consume("a", true));
        assertFalse(gate.consume("b", true));
        assertFalse(gate.consume("c", false));
        assertTrue(gate.consume("d", true));
        assertFalse(gate.consume("e", true));
    }

    @Test public void clearRemovesProgress() {
        ReadingGate gate = new ReadingGate();
        gate.consume("a", false);
        gate.consume("b", false);
        gate.consume("c", false);
        gate.clear();
        assertFalse(gate.consume("d", true));
    }

    @Test public void firstAndRepeatedReadsDoNotPrefetch() {
        ReadingGate gate = new ReadingGate();
        assertFalse(gate.shouldPrepare("a", "https://www.keepioo.com/news"));
        assertFalse(gate.consume("a", false));
        assertFalse(gate.shouldPrepare("a", "https://www.keepioo.com/news"));
        assertTrue(gate.shouldPrepare("b", "https://www.keepioo.com/news"));
        assertFalse(gate.consume("b", true));
        assertTrue(gate.shouldPrepare("c", "https://www.keepioo.com/news"));
        assertTrue(gate.consume("c", true));
        assertFalse(gate.shouldPrepare("d", "https://www.keepioo.com/news"));
    }

    @Test public void skipPreloadWithoutReturnToNews() {
        ReadingGate gate = new ReadingGate();
        gate.consume("a", false);
        assertFalse(gate.shouldPrepare("b", null));
        assertFalse(gate.shouldPrepare("b", "https://www.keepioo.com/"));
        assertFalse(gate.shouldPrepare("b", "https://www.keepioo.com/news/a"));
        assertFalse(gate.shouldPrepare("b", "https://www.keepioo.com/news?query=abc"));
        assertTrue(gate.shouldPrepare("b", "https://www.keepioo.com/news?page=2"));
    }

    @Test public void onlyNewsAndNumericPagesAreEligible() {
        assertTrue(ReadingGate.returnsToNews("https://www.keepioo.com/news"));
        assertTrue(ReadingGate.returnsToNews("https://www.keepioo.com/news?page=2"));
        assertFalse(ReadingGate.returnsToNews("https://www.keepioo.com/news?page=2&other=1"));
        assertFalse(ReadingGate.returnsToNews("https://www.keepioo.com/news/abc"));
        assertFalse(ReadingGate.returnsToNews("https://example.com/news?page=2"));
        assertFalse(ReadingGate.returnsToNews(null));
    }

    @Test public void resultJumpIsStillTheSameNewsList() {
        String news = "https://www.keepioo.com/news";
        assertEquals(news, ReadingGate.listAddress(news + "#news-results"));
        assertEquals(news + "?page=2", ReadingGate.listAddress(news + "?page=2#news-results"));
        assertEquals(news + "/article#news-results", ReadingGate.listAddress(news + "/article#news-results"));
        assertFalse(ReadingGate.returnsToNews(news + "#other#news-results"));
        assertFalse(ReadingGate.returnsToNews("https://example.com/news#news-results"));
        assertTrue(ReadingGate.returnsToNews(news + "#news-results"));
        assertTrue(ReadingGate.returnsToNews(news + "?page=2#news-results"));
        assertFalse(ReadingGate.returnsToNews(news + "?q=abc#news-results"));
        assertFalse(ReadingGate.returnsToNews(news + "/article#news-results"));
        assertFalse(ReadingGate.returnsToNews(news + "#news-results-extra"));
    }
}
