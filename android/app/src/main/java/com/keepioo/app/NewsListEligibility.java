package com.keepioo.app;

import java.util.HashSet;
import java.util.Set;

final class NewsListEligibility {
    // 검색 결과가 비었거나 숨겨진 경우 배너를 요청하지 않습니다.
    static final String CONTENT_CHECK = """
        (() => Array.from(document.querySelectorAll('#news-results + div > article a[href^="/news/"]')).some(card => {
            const rect = card.getBoundingClientRect();
            return card.textContent.trim().length > 0 && rect.width > 0 && rect.height > 0
                && rect.bottom > 0 && rect.top < innerHeight && getComputedStyle(card).visibility === 'visible';
        }))()
        """;

    // 웹의 공개 목록에서 생성하는 조건만 허용합니다. 검색어와 추적값은 제외합니다.
    static boolean accepts(String url) {
        if (url == null || url.length() > 512) return false;
        int split = url.indexOf('?');
        String base = split < 0 ? url : url.substring(0, split);
        if (!base.equals("https://www.keepioo.com/news") && !base.equals("https://www.keepioo.com/news/")) return false;
        if (split < 0) return true;
        Set<String> seen = new HashSet<>();
        for (String item : url.substring(split + 1).split("&", -1)) {
            int equal = item.indexOf('=');
            if (equal < 1) return false;
            String key = item.substring(0, equal);
            if (!seen.add(key)) return false;
            String value = item.substring(equal + 1);
            if (!valid(key, value)) return false;
        }
        return true;
    }

    private static boolean valid(String key, String value) {
        switch (key) {
            case "page": return value.matches("[1-9][0-9]{0,7}");
            case "status": return value.matches("ended|information|mixed|ongoing|planned");
            case "province": return value.matches("chungbuk|busan|daegu|chungnam|gangwon|daejeon|gyeongbuk|gyeonggi|"
                + "gyeongnam|incheon|jeju|jeonbuk|jeonnam-gwangju|nationwide|sejong|ulsan|seoul|unclassified");
            case "benefit":
                try {
                    return java.net.URLDecoder.decode(value, "UTF-8")
                        .matches("교통|교육|기타|문화|법률|양육|생계|에너지|의료|장례|주거|창업|금융|취업");
                } catch (IllegalArgumentException | java.io.UnsupportedEncodingException error) {
                    return false;
                }
            default: return false;
        }
    }
}
