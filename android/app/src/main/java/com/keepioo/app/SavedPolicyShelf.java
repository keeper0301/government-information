package com.keepioo.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AlertDialog;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;

final class SavedPolicyShelf {
    record Entry(String address, String title) {}
    private final MainActivity activity;
    private final ActivityResultLauncher<String> permission;
    private final ActivityResultLauncher<Intent> notificationSettings;
    private Runnable onPermissionGranted;
    private final SharedPreferences saved;
    private final SharedPreferences details;
    private final Consumer<String> open;
    private final ScrollView view;
    private final LinearLayout rows;
    private final SavedPolicyBackup backup;

    SavedPolicyShelf(MainActivity activity, Consumer<String> open) {
        this.activity = activity;
        this.open = open;
        saved = activity.getSharedPreferences("saved_policies", Context.MODE_PRIVATE);
        details = activity.getSharedPreferences("policy_shelf_details", Context.MODE_PRIVATE);
        permission = activity.registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
            Runnable action = onPermissionGranted;
            onPermissionGranted = null;
            if (granted && action != null) action.run();
            else refresh();
        });
        notificationSettings = activity.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> refresh());
        view = new ScrollView(activity);
        view.setFillViewport(true);
        rows = new LinearLayout(activity);
        rows.setOrientation(LinearLayout.VERTICAL);
        int edge = Math.round(16 * activity.getResources().getDisplayMetrics().density);
        rows.setPadding(edge, edge, edge, edge);
        view.addView(rows);
        view.setBackgroundColor(Color.WHITE);
        backup = new SavedPolicyBackup(activity, saved, details, this::refresh);
    }

    View view() { return view; }
    boolean contains(String address) { return address != null && saved.contains(address); }

    void toggle(String address, String title) {
        if (contains(address)) {
            saved.edit().remove(address).apply();
            details.edit().remove(address).remove(PolicyApplicationStatus.key(address)).apply();
            PolicyReminder.cancel(activity, address);
        } else saved.edit().putString(address, title == null || title.trim().isEmpty() ? address : title).apply();
    }

    void remember(String address, String title) {
        if (title == null || title.trim().isEmpty()) return;
        JSONArray next = new JSONArray();
        JSONObject entry = new JSONObject();
        try { entry.put("address", address).put("title", title); }
        catch (org.json.JSONException error) { return; }
        next.put(entry);
        JSONArray recent = recent();
        for (int i = 0; i < recent.length() && next.length() < 12; i++) {
            JSONObject item = recent.optJSONObject(i);
            if (item != null && !address.equals(item.optString("address"))) next.put(item);
        }
        details.edit().putString("recent", next.toString()).apply();
    }

    void updateDetails(String address, JSONObject data) {
        if (!contains(address)) return;
        String date = data.isNull("deadline") ? null : data.optString("deadline", null);
        String enabled = PolicyReminder.enabledDate(activity, address);
        if (enabled != null && (data.optBoolean("closed") || !Objects.equals(date, enabled))) {
            PolicyReminder.cancel(activity, address);
            Toast.makeText(activity, "정책 일정이 바뀌어 기존 마감 알림을 취소했습니다.", Toast.LENGTH_LONG).show();
        }
        details.edit().putString(address, data.toString()).apply();
    }

    void markUnavailable(String address) {
        if (!contains(address)) return;
        try { updateDetails(address, new JSONObject().put("unavailable", true)); }
        catch (org.json.JSONException ignored) { /* 저장 자료의 제목과 주소는 유지합니다. */ }
    }
    void refresh() {
        rows.removeAllViews();
        text("저장한 정책", 24);
        text("이 기기에 저장됩니다.", 15);
        List<Entry> entries = new ArrayList<>();
        saved.getAll().forEach((address, value) -> {
            if (PolicyLinks.detail(address) != null && value instanceof String) entries.add(new Entry(address, (String) value));
        });
        entries.sort(Comparator.comparing((Entry item) -> PolicyApplicationStatus.sortKey(details, item.address(), facts(item.address())))
            .thenComparing(Entry::title));
        if (!entries.isEmpty() && !PolicyReminder.permitted(activity))
            button("마감 알림이 꺼져 있어요 · 설정 열기", () -> notificationSettings.launch(PolicyReminder.settingsIntent(activity)));
        if (entries.isEmpty()) text("정책 상세에서 ‘이 정책 저장’을 눌러 보세요.", 16);
        for (Entry item : entries) {
            button(item.title(), () -> open.accept(item.address()));
            JSONObject facts = facts(item.address());
            // 공식 접수 마감과 내가 기록한 신청 완료 여부는 각각 표시합니다.
            button(PolicyApplicationStatus.label(details, item.address()), () ->
                PolicyApplicationStatus.choose(activity, details, item.address(), this::refresh));
            String deadline = facts.isNull("deadline") ? null : facts.optString("deadline", null);
            if (facts.optBoolean("unavailable")) text("공식 공고를 다시 확인해야 합니다.", 14);
            else if (facts.optBoolean("closed")) text("신청 마감", 14);
            else if (deadline != null) text("확인된 마감일 " + deadline, 14);
            else text("신청 기간은 공식 공고에서 확인하세요.", 14);
            if (facts.optJSONArray("documents") != null && facts.optJSONArray("documents").length() > 0) {
                button("준비 서류 확인", () -> checklist(item, facts.optJSONArray("documents")));
            }
            if (PolicyReminder.enabledDate(activity, item.address()) != null) {
                button("마감 알림 끄기", () -> { PolicyReminder.cancel(activity, item.address()); refresh(); });
            } else if (!facts.optBoolean("closed") && !facts.optBoolean("unavailable") && PolicyReminder.schedulable(deadline)) {
                button("마감 전날 알림 받기", () -> enableReminder(item, deadline));
            }
        }
        List<Entry> welfare = entries.stream().filter(item -> "welfare".equals(PolicyLinks.compareType(item.address()))).collect(java.util.stream.Collectors.toList());
        List<Entry> loans = entries.stream().filter(item -> "loan".equals(PolicyLinks.compareType(item.address()))).collect(java.util.stream.Collectors.toList());
        if (welfare.size() >= 2) button("저장한 복지 정책 비교", () -> PolicyCompareDialog.show(activity, "welfare", welfare, open));
        if (loans.size() >= 2) button("저장한 대출 정책 비교", () -> PolicyCompareDialog.show(activity, "loan", loans, open));
        JSONArray recent = recent();
        if (recent.length() > 0) {
            text("최근 본 정책", 20);
            button("최근 본 기록 지우기", () -> { details.edit().remove("recent").apply(); refresh(); });
        }
        for (int i = 0; i < recent.length(); i++) {
            JSONObject item = recent.optJSONObject(i);
            if (item == null) continue;
            String address = PolicyLinks.detail(item.optString("address"));
            if (address != null) button(item.optString("title"), () -> open.accept(address));
        }
        button("저장함 백업 파일 만들기", backup::exportFile);
        button("백업 파일에서 복원", backup::importFile);
        button("신청 일정 달력", () -> open.accept(PolicyLinks.SITE + "/calendar"));
    }

    private void enableReminder(Entry item, String deadline) {
        if (android.os.Build.VERSION.SDK_INT >= 33 && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            onPermissionGranted = () -> enableReminder(item, deadline);
            permission.launch(Manifest.permission.POST_NOTIFICATIONS);
            return;
        }
        if (!PolicyReminder.schedule(activity, item.address(), deadline))
            Toast.makeText(activity, "알림 설정과 마감일을 확인해 주세요.", Toast.LENGTH_LONG).show();
        refresh();
    }
    private void checklist(Entry item, JSONArray documents) {
        String[] labels = new String[documents.length()];
        boolean[] checked = new boolean[documents.length()];
        for (int i = 0; i < labels.length; i++) {
            labels[i] = documents.optString(i);
            checked[i] = details.getBoolean(item.address() + "#document=" + labels[i], false);
        }
        new AlertDialog.Builder(activity).setTitle("준비 서류")
            .setMultiChoiceItems(labels, checked, (dialog, index, value) ->
                details.edit().putBoolean(item.address() + "#document=" + labels[index], value).apply())
            .setPositiveButton("닫기", null).show();
    }

    private JSONObject facts(String address) {
        try { return new JSONObject(details.getString(address, "{}")); } catch (Exception error) { return new JSONObject(); }
    }
    private JSONArray recent() {
        try { return new JSONArray(details.getString("recent", "[]")); } catch (Exception error) { return new JSONArray(); }
    }
    private void text(String label, int size) {
        TextView text = new TextView(activity);
        text.setTextColor(Color.rgb(30, 41, 59));
        text.setTextSize(size);
        text.setText(label);
        rows.addView(text, new LinearLayout.LayoutParams(-1, -2));
    }
    private void button(String label, Runnable action) {
        Button button = new Button(activity);
        button.setText(label);
        button.setAllCaps(false);
        button.setOnClickListener(view -> action.run());
        rows.addView(button, new LinearLayout.LayoutParams(-1, -2));
    }
}
