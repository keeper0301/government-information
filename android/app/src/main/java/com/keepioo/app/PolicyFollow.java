package com.keepioo.app;

import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.Toast;
import androidx.appcompat.app.AlertDialog;
import java.util.function.Consumer;
import org.json.JSONArray;

final class PolicyFollow {
    static void checklist(MainActivity activity, SharedPreferences details, String address, JSONArray documents) {
        String[] labels = new String[documents.length()];
        boolean[] checked = new boolean[documents.length()];
        for (int i = 0; i < labels.length; i++) {
            labels[i] = documents.optString(i);
            checked[i] = details.getBoolean(address + "#document=" + labels[i], false);
        }
        new AlertDialog.Builder(activity).setTitle("준비 서류")
            .setMultiChoiceItems(labels, checked, (dialog, index, value) ->
                details.edit().putBoolean(address + "#document=" + labels[index], value).apply())
            .setPositiveButton("닫기", null).show();
    }

    static void search(MainActivity activity, String title, Consumer<String> open) {
        // 연도와 사이트 이름을 빼고 사용자가 검색어를 고칠 수 있게 합니다.
        var query = new android.widget.EditText(activity);
        query.setSingleLine();
        query.setText(title.split("[|｜]")[0].replaceAll("20[0-9]{2}년?도?", "").trim());
        new AlertDialog.Builder(activity).setTitle("지난 공고의 다음 모집 찾기")
            .setMessage("저장함에 신청 완료 기록이 없는 지난 공고입니다. 새 모집 여부는 검색 결과의 공식 공고에서 확인하세요.")
            .setView(query).setNegativeButton("닫기", null)
            .setPositiveButton("최근 공고 검색", (dialog, which) -> {
                String term = query.getText().toString().trim();
                if (!term.isEmpty()) open.accept(PolicyLinks.SITE + "/search?sort=latest&q=" + Uri.encode(term));
            }).show();
    }

    static void toggle(MainActivity activity, String address, Consumer<Runnable> ask, Runnable refresh) {
        if (PolicyWatchJob.watches(activity).contains(address)) {
            PolicyWatchJob.disable(activity, address);
            refresh.run();
            return;
        }
        new AlertDialog.Builder(activity).setTitle("이 공고의 변경 알림 받기")
            .setMessage("선택한 공고 주소를 키피오에 보내 하루 두 번 정도 확인합니다. 첫 조회 이후 일정·지원 내용·조건·서류의 문구가 바뀌면 알려드립니다. 기기 절전 상태에서는 늦어질 수 있습니다.")
            .setNegativeButton("취소", null)
            .setPositiveButton("알림 켜기", (dialog, which) -> ask.accept(() -> {
                if (!PolicyWatchJob.enable(activity, address))
                    Toast.makeText(activity, "알림을 예약하지 못했습니다. 기기 알림 설정을 확인하세요.", Toast.LENGTH_LONG).show();
                refresh.run();
            })).show();
    }
}
