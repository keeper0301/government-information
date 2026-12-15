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

    @Test public void filteredNewsOnly() {
        String base = "https://www.keepioo.com/news?";
        ReadingGate gate = new ReadingGate();
        for (String filter : new String[]{"benefit=문화", "province=seoul&page=2", "benefit=%EA%B8%B0%ED%83%80&status=ended"}) {
            assertTrue(ReadingGate.returnsToNews(base + filter + "#news-results"));
            gate.consume(filter, false);
        }
        assertTrue(gate.shouldPrepare("four", base + "province=unclassified"));
        assertTrue(gate.consume("four", true));
        for (String invalid : new String[]{"q=문화", "province=unknown", "page=2&page=3", "benefit=%", "status=",
                "benefit=문화&", "status=all", "province=seoul#other", "page=0", "benefit=문화&utm=test"})
            assertFalse(invalid, ReadingGate.returnsToNews(base + invalid));
    }

    @Test public void onlyDirectReturnFromReadArticle() {
        String list = "https://www.keepioo.com/news";
        String story = list + "/policy-brief-148973472";
        assertTrue(ReadingGate.listTap(story, list, list + "?province=seoul#news-results", true));
        assertFalse(ReadingGate.listTap(story, list, null, true));
        assertFalse(ReadingGate.listTap(story, list, list, false));
        assertFalse(ReadingGate.listTap(story, list, story, true));
        assertFalse(ReadingGate.listTap(list, list, list, true));
        assertFalse(ReadingGate.listTap(story, list + "?q=test", list, true));
    }
}
