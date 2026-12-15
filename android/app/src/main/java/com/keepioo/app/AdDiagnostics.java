package com.keepioo.app;

import android.util.Log;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.LoadAdError;

// 개인 정보나 화면 주소, 광고 응답 원문은 기록하지 않습니다.
final class AdDiagnostics {
    static void failed(String placement, AdError error) {
        Log.w("KeepioAds", placement + " 실패 " + error.getDomain() + " " + error.getCode());
    }

    static void event(String placement, String state) {
        Log.i("KeepioAds", placement + " " + state);
    }

    // 화면 전환 뒤 도착한 이전 배너의 신호가 새 배너의 기록에 섞이지 않게 합니다.
    static Runnable observe(AdView candidate, String placement, Runnable loaded, Runnable failed) {
        BannerTrace trace = new BannerTrace();
        candidate.setAdListener(new AdListener() {
            @Override public void onAdLoaded() {
                trace.loaded();
                loaded.run();
            }
            @Override public void onAdFailedToLoad(LoadAdError error) {
                if (!trace.failed()) return;
                AdDiagnostics.failed(placement, error);
                failed.run();
            }
            @Override public void onAdImpression() {
                trace.impression();
                event(placement, "노출");
            }
        });
        return () -> {
            String outcome = trace.finish();
            if (outcome != null) event(placement, outcome);
        };
    }
}
