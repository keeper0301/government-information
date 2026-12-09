package com.keepioo.app;

import android.net.Uri;

final class PolicyLinks {
    static final String SITE = "https://www.keepioo.com";
    private static final String UUID = "[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}";

    private PolicyLinks() {}

    static String detail(String address) {
        return normalize(address, "(?:welfare|policy|loan)");
    }

    // 뉴스 링크는 앱에서 열되 정책 저장과 마감 알림 대상에는 포함하지 않습니다.
    static String incoming(String address) {
        return normalize(address, "(?:welfare|policy|loan|news)");
    }

    private static String normalize(String address, String section) {
        if (address == null) return null;
        Uri uri = Uri.parse(address);
        if (!"https".equals(uri.getScheme())
            || !("www.keepioo.com".equals(uri.getHost()) || "keepioo.com".equals(uri.getHost()))
            || uri.getUserInfo() != null || uri.getPort() != -1) return null;
        String path = uri.getPath();
        if (path == null || !path.matches("/" + section + "/[A-Za-z0-9._-]+/?")) return null;
        if (path.endsWith("/")) path = path.substring(0, path.length() - 1);
        return path.endsWith("/.") || path.endsWith("/..") ? null : SITE + path;
    }

    static String compareType(String address) {
        String detail = detail(address);
        if (detail == null) return null;
        String path = Uri.parse(detail).getPath();
        if (path.matches("/welfare/" + UUID)) return "welfare";
        if (path.matches("/loan/" + UUID)) return "loan";
        return null;
    }
}
