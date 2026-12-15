package com.keepioo.app;

import android.util.Log;
import com.google.android.gms.ads.AdError;

// 개인 정보나 화면 주소, 광고 응답 원문은 기록하지 않습니다.
final class AdDiagnostics {
    static void failed(String placement, AdError error) {
        Log.w("KeepioAds", placement + " 실패 " + error.getDomain() + " " + error.getCode());
    }

    static void event(String placement, String state) {
        Log.i("KeepioAds", placement + " " + state);
    }
}
