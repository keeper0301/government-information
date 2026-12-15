package com.keepioo.app;
import android.net.Uri;
import android.view.View;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.LinearLayout;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.MobileAds;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.UserMessagingPlatform;
// 앱에서 허용한 화면과 도달 지점에서만 동의를 확인하고 배너를 요청합니다.
final class NewsBanner {
    private static final String ARTICLE_END_CHECK = """
        (() => {
            const source = document.querySelector('main > article > aside');
            return Boolean(source?.querySelector('a[target="_blank"]') &&
                source.getBoundingClientRect().bottom <= window.innerHeight - 120);
        })()
        """;
    private static final String HOME_CONTENT_CHECK = """
        (() => {
            const introduction = document.querySelector('main > section');
            return Boolean(introduction && window.scrollY >= 200 &&
                introduction.getBoundingClientRect().bottom <= window.innerHeight - 120);
        })()
        """;
    private static final String POLICY_CONTENT_CHECK = """
        (() => {
            const content = document.querySelector('main [data-app-banner-content]');
            return Boolean(content && content.getBoundingClientRect().bottom <= window.innerHeight - 120);
        })()
        """;
    private final MainActivity activity;
    private final LinearLayout space;
    private final Button privacyButton;
    private final ConsentInformation consent;
    private final NewsInterstitial interstitial;
    private AdView ad;
    private Runnable finishTrace;
    private String pageAddress;
    private String contentCheck;
    private boolean contentReached;
    private final ScrollCheck scrollCheck = new ScrollCheck();
    private int unitResource;
    private boolean requestedConsent;
    private boolean initializing;
    private boolean ready;
    private boolean closed;
    private final BannerRetry retry = new BannerRetry();
    NewsBanner(MainActivity activity, LinearLayout space, Button privacyButton) {
        this.activity = activity;
        this.space = space;
        this.privacyButton = privacyButton;
        consent = UserMessagingPlatform.getConsentInformation(activity);
        interstitial = new NewsInterstitial(activity, consent);
        privacyButton.setOnClickListener(view ->
            UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
                if (closed || error != null) return;
                clear();
                interstitial.clear();
                applyConsent();
            }));
    }
    void update(String address) {
        address = ReadingGate.listAddress(address);
        if (closed || java.util.Objects.equals(pageAddress, address)) return;
        pageAddress = address;
        contentReached = false;
        clear();
        Uri uri = address == null ? null : Uri.parse(address);
        boolean trusted = uri != null && "https".equals(uri.getScheme())
            && "www.keepioo.com".equals(uri.getHost())
            && uri.getUserInfo() == null && uri.getPort() == -1;
        String path = trusted ? uri.getPath() : null;
        boolean newsList = NewsListEligibility.accepts(address);
        boolean policyList = "/search".equals(path) || "/welfare".equals(path);
        if (!policyList && uri != null && uri.getQuery() != null) path = null;
        boolean policyDetail = path != null && path.matches("/welfare/[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}/?");
        boolean home = "/".equals(path);
        boolean article = path != null && path.matches("/news/[a-z0-9-]+/?");
        contentCheck = newsList ? NewsListEligibility.CONTENT_CHECK
            : policyList || policyDetail ? POLICY_CONTENT_CHECK
            : home ? HOME_CONTENT_CHECK : article ? ARTICLE_END_CHECK : null;
        unitResource = home ? R.string.home_banner_id : article ? R.string.news_detail_banner_id
            : policyList ? R.string.policy_list_banner_id : policyDetail ? R.string.policy_detail_banner_id
            : newsList ? R.string.news_banner_id : 0;
        if (unitResource != 0 && activity.getString(unitResource).isEmpty()) unitResource = 0;
        if (unitResource == 0) return;
        if (ready) show();
        if (article) requestConsent();
        else if (newsList) space.postDelayed(() -> {
            if (!closed && NewsListEligibility.accepts(pageAddress)) checkContentPosition(activity.getBridge().getWebView());
        }, 350);
    }
    private void requestConsent() {
        if (!requestedConsent) {
            requestedConsent = true;
            consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(),
                () -> {
                    if (!closed) UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, error -> applyConsent());
                },
                error -> applyConsent());
        }
    }
    void checkContentPosition(WebView view) {
        if (closed || contentCheck == null || contentReached
            || !java.util.Objects.equals(pageAddress, ReadingGate.listAddress(view.getUrl())) || !scrollCheck.begin()) return;
        String checkedAddress = pageAddress;
        // 화면별 콘텐츠 기준 지점까지 읽었을 때 광고 자리를 엽니다.
        view.evaluateJavascript(contentCheck, result -> {
            if (scrollCheck.finish() && !closed) view.postOnAnimation(() -> checkContentPosition(view));
            if (closed || !"true".equals(result) || !checkedAddress.equals(pageAddress)
                || !checkedAddress.equals(ReadingGate.listAddress(view.getUrl()))) return;
            contentReached = true;
            requestConsent();
            if (ready) showEligibleAds();
        });
    }
    boolean showAfterReading(String previousAddress, Runnable returnToList) {
        return contentReached && unitResource == R.string.news_detail_banner_id
            && ReadingGate.returnsToNews(previousAddress)
            && interstitial.show(pageAddress, returnToList);
    }
    private void applyConsent() {
        if (closed) return;
        privacyButton.setVisibility(consent.getPrivacyOptionsRequirementStatus()
            == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED ? View.VISIBLE : View.GONE);
        if (!consent.canRequestAds()) return;
        if (ready) {
            showEligibleAds();
            return;
        }
        if (initializing) return;
        initializing = true;
        new Thread(() -> MobileAds.initialize(activity, status -> activity.runOnUiThread(() -> {
            if (closed) return;
            ready = true;
            showEligibleAds();
        }))).start();
    }
    private void showEligibleAds() {
        show();
        if (contentReached && unitResource == R.string.news_detail_banner_id) interstitial.prepare(pageAddress);
    }
    private void show() {
        if (closed || unitResource == 0 || (contentCheck != null && !contentReached)
            || ad != null || !consent.canRequestAds()) return;
        String unitId = activity.getString(unitResource);
        if (unitId.isEmpty() || !retry.allowed(unitResource, android.os.SystemClock.elapsedRealtime())) return;
        int pixels = space.getParent() instanceof View ? ((View) space.getParent()).getWidth() : 0;
        if (pixels <= 0) {
            space.post(() -> {
                if (space.getParent() instanceof View && ((View) space.getParent()).getWidth() > 0) show();
            });
            return;
        }
        int width = (int) (pixels / activity.getResources().getDisplayMetrics().density);
        AdView candidate = new AdView(activity);
        ad = candidate;
        AdSize size = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, width);
        candidate.setAdSize(size);
        candidate.setAdUnitId(unitId);
        String placement = activity.getResources().getResourceEntryName(unitResource);
        finishTrace = AdDiagnostics.observe(candidate, placement, () -> {
            if (ad != candidate) return;
            AdDiagnostics.event(placement, "배정");
            candidate.setVisibility(View.VISIBLE);
        }, () -> {
            if (ad != candidate) return;
            retry.failed(unitResource, android.os.SystemClock.elapsedRealtime());
            clear();
        });
        // 광고가 늦게 도착해도 뉴스와 메뉴 위치가 겹치거나 밀리지 않게 자리를 먼저 잡습니다.
        candidate.setVisibility(View.INVISIBLE);
        space.addView(candidate, new LinearLayout.LayoutParams(
            size.getWidthInPixels(activity), size.getHeightInPixels(activity)));
        space.setVisibility(View.VISIBLE);
        AdDiagnostics.event(placement, "요청");
        candidate.loadAd(new AdRequest.Builder().build());
    }
    private void clear() {
        space.setVisibility(View.GONE);
        space.removeAllViews();
        if (ad != null) {
            if (finishTrace != null) finishTrace.run();
            finishTrace = null;
            AdView previous = ad;
            ad = null;
            previous.destroy();
        }
    }
    void close() {
        closed = true;
        interstitial.close();
        clear();
    }
}
