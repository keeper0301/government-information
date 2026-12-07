package com.keepioo.app;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.appcompat.app.AlertDialog;

final class PolicyApplicationStatus {
    private static final String[] OPTIONS = {"신청 전", "신청 완료"};

    static String key(String address) {
        return address + "#application-completed";
    }

    static String label(SharedPreferences details, String address) {
        return "내 신청 상태 · " + OPTIONS[selected(details, address)];
    }

    static void choose(Context context, SharedPreferences details, String address, Runnable refresh) {
        new AlertDialog.Builder(context)
            .setTitle("내 신청 상태 변경")
            .setSingleChoiceItems(OPTIONS, selected(details, address), (dialog, choice) -> {
                // 공식 공고가 갱신되어도 사용자가 기록한 상태를 유지합니다.
                details.edit().putBoolean(key(address), choice == 1).apply();
                dialog.dismiss();
                refresh.run();
            })
            .setNegativeButton("취소", null)
            .show();
    }

    private static int selected(SharedPreferences details, String address) {
        return details.getBoolean(key(address), false) ? 1 : 0;
    }
}
