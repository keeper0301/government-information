package com.keepioo.app;

import android.net.Uri;
import android.view.View;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.LinearLayout;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.UserMessagingPlatform;

// 광고 동의 상태를 확인한 뒤 정책뉴스 목록과 검수 기사 끝에 배너를 요청합니다.
final class NewsBanner {
    private static final String ARTICLE_END_CHECK = """
        (() => {
            const source = document.querySelector('main > article > aside');
            return Boolean(source?.querySelector('a[target="_blank"]') &&
                source.getBoundingClientRect().bottom <= window.innerHeight - 120);
        })()
        """;
    private final MainActivity activity;
    private final LinearLayout space;
    private final Button privacyButton;
    private final ConsentInformation consent;
    private final NewsInterstitial interstitial;
    private AdView ad;
    private String pageAddress;
    private boolean articlePage;
    private boolean articleEndReached;
    private boolean checkingArticleEnd;
    private int unitResource;
    private boolean requestedConsent;
    private boolean initializing;
    private boolean ready;
    private boolean closed;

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
        if (closed || java.util.Objects.equals(pageAddress, address)) return;
        pageAddress = address;
        articleEndReached = false;
        clear();
        Uri uri = address == null ? null : Uri.parse(address);
        boolean trusted = uri != null && "https".equals(uri.getScheme())
            && "www.keepioo.com".equals(uri.getHost())
            && uri.getUserInfo() == null && uri.getPort() == -1 && uri.getQuery() == null;
        String path = trusted ? uri.getPath() : null;
        articlePage = path != null && path.matches("/news/[a-z0-9-]+/?");
        unitResource = articlePage ? R.string.news_detail_banner_id
            : "/news".equals(path) ? R.string.news_banner_id : 0;
        if (unitResource == 0) return;
        if (ready) show();
        if (!requestedConsent) {
            requestedConsent = true;
            consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(),
                () -> {
                    if (!closed) UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, error -> applyConsent());
                },
                error -> applyConsent());
        }
    }

    void checkArticleEnd(WebView view) {
        if (closed || !articlePage || articleEndReached || checkingArticleEnd
            || !java.util.Objects.equals(pageAddress, view.getUrl())) return;
        String checkedAddress = pageAddress;
        checkingArticleEnd = true;
        // 출처와 관련 가이드가 포함된 영역을 통과한 뒤 광고 자리를 엽니다.
        view.evaluateJavascript(ARTICLE_END_CHECK, result -> {
            checkingArticleEnd = false;
            if (closed || !"true".equals(result) || !checkedAddress.equals(pageAddress)
                || !checkedAddress.equals(view.getUrl())) return;
            articleEndReached = true;
            if (ready) showEligibleAds();
        });
    }

    boolean showAfterReading(String previousAddress, Runnable returnToList) {
        return articleEndReached && "https://www.keepioo.com/news".equals(previousAddress)
            && interstitial.show(pageAddress, returnToList);
    }

    private void showEligibleAds() {
        show();
        if (articleEndReached) interstitial.prepare();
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

    private void show() {
        if (closed || unitResource == 0 || (articlePage && !articleEndReached)
            || ad != null || !consent.canRequestAds()) return;
        String unitId = activity.getString(unitResource);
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
        candidate.setAdListener(new AdListener() {
            @Override public void onAdLoaded() {
                if (ad == candidate) candidate.setVisibility(View.VISIBLE);
            }

            @Override public void onAdFailedToLoad(LoadAdError error) {
                if (ad == candidate) clear();
            }
        });
        // 광고가 늦게 도착해도 뉴스와 메뉴 위치가 겹치거나 밀리지 않게 자리를 먼저 잡습니다.
        candidate.setVisibility(View.INVISIBLE);
        space.addView(candidate, new LinearLayout.LayoutParams(
            size.getWidthInPixels(activity), size.getHeightInPixels(activity)));
        space.setVisibility(View.VISIBLE);
        candidate.loadAd(new AdRequest.Builder().build());
    }

    private void clear() {
        space.setVisibility(View.GONE);
        space.removeAllViews();
        if (ad != null) {
            ad.destroy();
            ad = null;
        }
    }

    void close() {
        closed = true;
        interstitial.close();
        clear();
    }
}
