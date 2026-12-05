package com.keepioo.app;

import android.net.Uri;
import android.view.View;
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

// 광고 동의 상태를 확인한 뒤 정책뉴스 목록에서만 배너를 요청합니다.
final class NewsBanner {
    private final MainActivity activity;
    private final LinearLayout space;
    private final Button privacyButton;
    private final ConsentInformation consent;
    private AdView ad;
    private boolean inNews;
    private boolean requestedConsent;
    private boolean initializing;
    private boolean ready;
    private boolean closed;

    NewsBanner(MainActivity activity, LinearLayout space, Button privacyButton) {
        this.activity = activity;
        this.space = space;
        this.privacyButton = privacyButton;
        consent = UserMessagingPlatform.getConsentInformation(activity);
        privacyButton.setOnClickListener(view ->
            UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
                if (closed || error != null) return;
                clear();
                applyConsent();
            }));
    }

    void update(String address) {
        Uri uri = address == null ? null : Uri.parse(address);
        inNews = uri != null && "https".equals(uri.getScheme())
            && "www.keepioo.com".equals(uri.getHost())
            && "/news".equals(uri.getPath()) && uri.getQuery() == null;
        if (!inNews) {
            clear();
            return;
        }
        if (ready) {
            show();
        }
        if (!requestedConsent) {
            requestedConsent = true;
            consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(),
                () -> {
                    if (!closed) UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, error -> applyConsent());
                },
                error -> applyConsent());
        }
    }

    private void applyConsent() {
        if (closed) return;
        privacyButton.setVisibility(consent.getPrivacyOptionsRequirementStatus()
            == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED ? View.VISIBLE : View.GONE);
        if (!consent.canRequestAds()) return;
        if (ready) {
            show();
            return;
        }
        if (initializing) return;
        initializing = true;
        new Thread(() -> MobileAds.initialize(activity, status -> activity.runOnUiThread(() -> {
            if (closed) return;
            ready = true;
            show();
        }))).start();
    }

    private void show() {
        if (closed || !inNews || ad != null || !consent.canRequestAds()) return;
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
        candidate.setAdUnitId(activity.getString(R.string.news_banner_id));
        candidate.setAdListener(new AdListener() {
            @Override public void onAdLoaded() {
                if (ad == candidate && inNews) candidate.setVisibility(View.VISIBLE);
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
        clear();
    }
}
