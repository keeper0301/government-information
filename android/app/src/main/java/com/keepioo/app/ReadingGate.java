package com.keepioo.app;

import java.util.HashSet;
import java.util.Set;

final class ReadingGate {
    private final Set<String> articles = new HashSet<>();

    // 첫 기사를 읽은 뒤 다른 기사의 끝에 도달했을 때부터 준비합니다.
    boolean shouldPrepare(String path, String previousAddress) {
        if (!returnsToNews(previousAddress)) return false;
        return articles.size() >= 2 || (articles.size() == 1 && !articles.contains(path));
    }

    // 결과 바로가기는 같은 목록 안의 이동입니다. 검색어나 다른 주소는 그대로 둡니다.
    static String listAddress(String url) {
        if (url == null || !url.endsWith("#news-results")) return url;
        String base = url.substring(0, url.indexOf('#'));
        return url.equals(base + "#news-results") && isList(base) ? base : url;
    }

    static boolean returnsToNews(String url) {
        return isList(listAddress(url));
    }

    private static boolean isList(String url) {
        return NewsListEligibility.accepts(url);
    }

    // 외부 공유, 자동 이동, 다른 기사에서 넘어온 경우에는 집계하지 않습니다.
    static boolean listTap(String current, String target, String previous, boolean userTap) {
        return userTap && "https://www.keepioo.com/news".equals(target)
            && current != null && current.matches("https://www[.]keepioo[.]com/news/[a-z0-9-]+/?")
            && returnsToNews(previous);
    }

    boolean consume(String path, boolean ready) {
        // 준비가 늦어져도 세 편까지만 기억하고 다음 목록 복귀 때 다시 확인합니다.
        if (articles.size() < 3) articles.add(path);
        if (articles.size() < 3 || !ready) return false;
        articles.clear();
        return true;
    }

    void clear() { articles.clear(); }
}
