package com.keepioo.app;

import android.net.Uri;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayInputStream;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

final class SubscriptionNavigation {
    private static final Set<String> SITE_ORIGINS = new HashSet<>(Arrays.asList(
        "https://www.keepioo.com", "https://keepioo.com"
    ));

    // 새로 생성되는 링크도 검사해 페이지 이동 이후 다시 나타나지 않게 합니다.
    private static final String HIDE_PURCHASE_LINKS = """
        (() => {
            if (window.top !== window || window.keepioPurchaseNavigationInstalled) return;
            window.keepioPurchaseNavigationInstalled = true;
            const selector = 'a[href], form[action], button[formaction], input[formaction]';
            // 앱에서는 가격 페이지로 이어질 수 있는 신청서 초안 버튼도 숨깁니다.
            const paidLink = path => /^\\/(pricing|checkout)(\\/|$)/.test(path) ||
                /^\\/(welfare|loan)\\/[^/]+\\/draft\\/?$/.test(path);
            const isPurchase = (value) => {
                if (!value) return false;
                try {
                    const url = new URL(value, location.href);
                    const host = url.hostname.toLowerCase();
                    if (host === 'tosspayments.com' || host.endsWith('.tosspayments.com')) return true;
                    if (host !== 'keepioo.com' && host !== 'www.keepioo.com') return false;
                    const path = decodeURIComponent(url.pathname).toLowerCase();
                    if (paidLink(path)) return true;
                    const next = url.searchParams.get('next');
                    if (next) {
                        const target = new URL(next, url);
                        return /^(www\\.)?keepioo\\.com$/.test(target.hostname) &&
                            paidLink(decodeURIComponent(target.pathname).toLowerCase());
                    }
                } catch {}
                return false;
            };
            const isPurchaseControl = (control) => isPurchase(control.getAttribute('href') ||
                control.getAttribute('formaction') || control.getAttribute('action'));
            const hide = (control) => {
                if (isPurchaseControl(control)) control.style.setProperty('display', 'none', 'important');
                else if (control.hasAttribute('data-keepio-purchase-hidden')) control.style.removeProperty('display');
                control.toggleAttribute('data-keepio-purchase-hidden', isPurchaseControl(control));
            };
            const scan = (node) => {
                if (node.nodeType !== Node.ELEMENT_NODE) return;
                if (node.matches(selector) || node.hasAttribute('data-keepio-purchase-hidden')) hide(node);
                node.querySelectorAll(selector).forEach(hide);
            };
            const block = (event) => {
                const target = event.target instanceof Element && event.target.closest(selector);
                if (target && isPurchaseControl(target)) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }
            };
            document.addEventListener('click', block, true);
            document.addEventListener('submit', block, true);
            new MutationObserver((records) => {
                for (const record of records) {
                    if (record.type === 'attributes') scan(record.target);
                    else record.addedNodes.forEach(scan);
                }
            }).observe(document, { subtree: true, childList: true, attributes: true,
                attributeFilter: ['href', 'action', 'formaction'] });
            if (document.documentElement) scan(document.documentElement);
        })();
        """;

    private SubscriptionNavigation() {}

    static void install(WebView view) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(view, HIDE_PURCHASE_LINKS, SITE_ORIGINS);
        }
    }

    static void hidePurchaseLinks(WebView view, String address) {
        Uri uri = address == null ? Uri.EMPTY : Uri.parse(address);
        if (isSite(uri.getHost()) && "https".equalsIgnoreCase(uri.getScheme())) {
            view.evaluateJavascript(HIDE_PURCHASE_LINKS, null);
        }
    }

    static boolean isBlocked(Uri uri) {
        String host = uri.getHost();
        if (host == null) return false;
        host = host.toLowerCase(Locale.ROOT);
        if (host.equals("tosspayments.com") || host.endsWith(".tosspayments.com")) return true;
        if (!isSite(host)) return false;
        if (isPurchasePath(uri.getPath())) return true;
        String next = uri.getQueryParameter("next");
        if (next == null) return false;
        Uri target = Uri.parse(next);
        return (target.getHost() == null || isSite(target.getHost()))
            && isPurchasePath(target.getPath());
    }

    private static boolean isPurchasePath(String path) {
        if (path == null) return false;
        path = path.toLowerCase(Locale.ROOT);
        return path.equals("/pricing") || path.startsWith("/pricing/")
            || path.equals("/checkout") || path.startsWith("/checkout/");
    }

    private static boolean isSite(String host) {
        return "keepioo.com".equalsIgnoreCase(host) || "www.keepioo.com".equalsIgnoreCase(host);
    }

    // 일반 페이지로 이동할 때 다시 결제 요청이 실행되지 않도록 빈 응답을 반환합니다.
    static WebResourceResponse blockedResponse() {
        return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
    }
}
