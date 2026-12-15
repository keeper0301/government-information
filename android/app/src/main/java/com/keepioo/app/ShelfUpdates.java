package com.keepioo.app;

import android.content.SharedPreferences;
import android.view.View;

// 저장함을 열어 둔 사이 공고 일정이나 마감 예약이 바뀌면 최신 값을 다시 읽습니다.
final class ShelfUpdates implements View.OnAttachStateChangeListener,
        SharedPreferences.OnSharedPreferenceChangeListener {
    private final View view;
    private final SharedPreferences details;
    private final SharedPreferences reminders;
    private final Runnable redraw;

    ShelfUpdates(View view, SharedPreferences details, Runnable refresh) {
        this.view = view;
        this.details = details;
        reminders = view.getContext().getSharedPreferences("policy_reminders", 0);
        redraw = () -> {
            if (view.isAttachedToWindow() && view.getVisibility() == View.VISIBLE) refresh.run();
        };
    }

    @Override public void onViewAttachedToWindow(View attached) {
        details.registerOnSharedPreferenceChangeListener(this);
        reminders.registerOnSharedPreferenceChangeListener(this);
    }

    @Override public void onViewDetachedFromWindow(View detached) {
        details.unregisterOnSharedPreferenceChangeListener(this);
        reminders.unregisterOnSharedPreferenceChangeListener(this);
        view.removeCallbacks(redraw);
    }

    @Override public void onSharedPreferenceChanged(SharedPreferences store, String key) {
        // 체크한 서류, 신청 상태, 최근 본 목록 등의 변경은 기존 화면 동작에 맡깁니다.
        if (view.getVisibility() != View.VISIBLE || key == null || !key.equals(PolicyLinks.detail(key))) return;
        // 같은 공고의 날짜 변경과 알림 취소가 연이어 오면 한 번만 갱신합니다.
        view.removeCallbacks(redraw);
        view.post(redraw);
    }
}
