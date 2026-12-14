package com.keepioo.app;

import android.os.SystemClock;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import java.util.HashSet;
import java.util.Set;

final class NewsInterstitial {
    private static final long DISPLAY_INTERVAL = 5 * 60_000L;
    private static final long LOAD_RETRY_INTERVAL = 60_000L;
    private static final long MAX_AD_AGE = 55 * 60_000L;
    private final MainActivity activity;
    private final ConsentInformation consent;
    private final String unitId;
    private final Set<String> completedArticles = new HashSet<>();
    private InterstitialAd loadedAd;
    private long loadedAt;
    private long nextLoadAt;
    private long nextDisplayAt;
    private boolean loading;
    private boolean showing;
    private boolean closed;
    private int generation;

    NewsInterstitial(MainActivity activity, ConsentInformation consent) {
        this.activity = activity;
        this.consent = consent;
        unitId = activity.getString(R.string.news_interstitial_id);
    }

    void prepare() {
        long now = SystemClock.elapsedRealtime();
        if (closed || unitId.isEmpty() || !consent.canRequestAds() || loading || showing
            || now < nextLoadAt || now < nextDisplayAt) return;
        if (loadedAd != null && now - loadedAt < MAX_AD_AGE) return;
        loadedAd = null;
        loading = true;
        int requestGeneration = generation;
        InterstitialAd.load(activity, unitId, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override public void onAdLoaded(InterstitialAd ad) {
                if (closed || requestGeneration != generation) return;
                loading = false;
                if (consent.canRequestAds()) {
                    loadedAd = ad;
                    loadedAt = SystemClock.elapsedRealtime();
                }
            }

            @Override public void onAdFailedToLoad(LoadAdError error) {
                if (closed || requestGeneration != generation) return;
                loading = false;
                AdDiagnostics.failed("전면 불러오기", error);
                nextLoadAt = SystemClock.elapsedRealtime() + LOAD_RETRY_INTERVAL;
            }
        });
    }

    boolean show(String articleAddress, Runnable returnToList) {
        if (closed || unitId.isEmpty() || !consent.canRequestAds()) return false;
        if (showing) return true;
        long now = SystemClock.elapsedRealtime();
        if (now < nextDisplayAt) return false;

        // 서로 다른 기사 세 편의 하단까지 읽고 목록으로 돌아갈 때만 표시합니다.
        completedArticles.add(android.net.Uri.parse(articleAddress).getPath().replaceFirst("/$", ""));
        if (completedArticles.size() < 3) return false;
        completedArticles.clear();
        if (loadedAd == null || now - loadedAt >= MAX_AD_AGE) return false;
        InterstitialAd ad = loadedAd;
        loadedAd = null;
        showing = true;
        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override public void onAdImpression() { AdDiagnostics.event("전면", "노출"); }
            @Override public void onAdDismissedFullScreenContent() { finish(); }
            @Override public void onAdFailedToShowFullScreenContent(AdError error) {
                AdDiagnostics.failed("전면 표시", error);
                finish();
            }

            private void finish() {
                if (!showing) return;
                showing = false;
                nextDisplayAt = SystemClock.elapsedRealtime() + DISPLAY_INTERVAL;
                if (!closed) returnToList.run();
            }
        });
        ad.show(activity);
        return true;
    }

    void clear() {
        generation++;
        loading = false;
        loadedAd = null;
        completedArticles.clear();
    }

    void close() {
        closed = true;
        clear();
    }
}
