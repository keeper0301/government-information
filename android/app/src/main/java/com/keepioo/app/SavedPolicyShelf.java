package com.keepioo.app;
import android.Manifest;
import android.content.*;
import android.graphics.Color;
import android.view.View;
import android.widget.*;
import android.widget.Toast;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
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
            else Toast.makeText(activity, "알림을 켜려면 휴대폰 알림 권한을 허용해 주세요.", Toast.LENGTH_LONG).show();
        });
        notificationSettings = activity.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> refresh());
        view = new ScrollView(activity);
        view.addOnAttachStateChangeListener(new ShelfUpdates(view, details, this::refresh));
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
            PolicyApplicationStatus.clear(details, address);
            PolicyWatchJob.disable(activity, address);
            PolicyReminder.cancel(activity, address);
            QuarterlyReminder.removed(activity, address);
        } else saved.edit().putString(address, title == null || title.trim().isEmpty() ? address : title).apply();
        PolicyWidget.refresh(activity);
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
        String message = data.optBoolean("unavailable") ? null : PolicyReminder.checkChange(activity, address, data);
        if (message != null) Toast.makeText(activity, message, Toast.LENGTH_LONG).show();
        if (data.toString().equals(details.getString(address, null))) return;
        details.edit().putString(address, data.toString()).apply();
        if (view.getVisibility() != View.VISIBLE) PolicyWidget.refresh(activity);
    }
    void markUnavailable(String address) {
        try { updateDetails(address, facts(address).put("unavailable", true)); }
        catch (org.json.JSONException ignored) { /* 저장 자료의 제목과 주소는 유지합니다. */ }
    }
    void refresh() { refresh(null); }
    private void refresh(String changed) {
        PolicyWidget.refresh(activity);
        rows.removeAllViews();
        text("이 기기에 저장됩니다.", 15);
        List<Entry> entries = new ArrayList<>();
        saved.getAll().forEach((address, value) -> {
            if (PolicyLinks.detail(address) != null && value instanceof String) entries.add(new Entry(address, (String) value));
        });
        text("저장한 정책 " + entries.size() + "건", 24);
        entries.sort(Comparator.comparing((Entry item) -> PolicyApplicationStatus.sortKey(details, item.address(), facts(item.address())))
            .thenComparing(Entry::title));
        button(PolicyDigestSettings.label(activity), () -> PolicyDigestSettings.show(activity, this::askPermission, this::refresh));
        boolean allOff = !activity.getSystemService(android.app.NotificationManager.class).areNotificationsEnabled();
        if (allOff || !PolicyDigestSettings.allowed(activity))
            button(allOff ? "키피오 알림이 꺼져 있어요 · 설정 열기" : "새 정책 알림 · 휴대폰 설정 열기", () -> notificationSettings.launch(
                PolicyReminder.settingsIntent(activity, PolicyDigestJob.CHANNEL)));
        if (!allOff && !entries.isEmpty() && !PolicyReminder.permitted(activity))
            button("마감 알림이 꺼져 있어요 · 설정 열기", () -> notificationSettings.launch(PolicyReminder.settingsIntent(activity)));
        if (entries.isEmpty()) text("정책 상세에서 ‘이 정책 저장’을 눌러 보세요.", 16);
        for (Entry item : entries) {
            Button title = button(item.title(), () -> open.accept(item.address()));
            // 신청 상태 변경으로 순서가 바뀌면 해당 정책을 다시 보여 줍니다.
            if (item.address().equals(changed)) title.post(() -> {
                if (title.getParent() == rows) view.scrollTo(0, title.getTop() - rows.getPaddingTop());
            });
            JSONObject facts = facts(item.address());
            boolean closed = PolicyApplicationStatus.closed(item.address(), facts);
            String period = QuarterlyReminder.period(activity, item.address());
            button(PolicyApplicationStatus.label(details, item.address()), () ->
                PolicyApplicationStatus.choose(activity, details, item.address(), () -> refresh(item.address())));
            String deadline = facts.isNull("deadline") ? null : facts.optString("deadline", null);
            if (facts.optBoolean("unavailable")) text("공식 공고를 다시 확인해야 합니다.", 14);
            else if (closed) text(period == null ? "신청 마감" : period, 14);
            else if (ApplicationStage.calendarDay(deadline) >= 0) button("마감 " + deadline + " · 달력에 추가", () -> PolicyApplicationStatus.calendar(activity, item, deadline));
            else text("신청 기간은 공식 공고에서 확인하세요.", 14);
            if (facts.optJSONArray("documents") != null && facts.optJSONArray("documents").length() > 0) {
                button("준비 서류 확인", () -> PolicyFollow.checklist(activity, details, item.address(), facts.optJSONArray("documents")));
            }
            boolean pending = ApplicationStage.allowsReminder(PolicyApplicationStatus.selected(details, item.address()));
            if (pending && closed && period == null) button("지난 공고 · 다음 모집 찾기", () -> PolicyFollow.search(activity, item.title(), open));
            if (PolicyLinks.compareType(item.address()) != null) {
                boolean watching = PolicyWatchJob.watches(activity).contains(item.address());
                button(watching ? "공고 변경 알림 끄기" : "공고 변경 알림 받기", () -> PolicyFollow.toggle(activity, item.address(), this::askPermission, this::refresh));
            }
            if (QuarterlySchedule.supported(item.address())) button(QuarterlyReminder.enabled(activity) ? "분기 알림 끄기" : "다음 모집 알림 받기",
                    () -> PolicyApplicationStatus.quarterly(activity, item.address(), this::askPermission, this::refresh));
            if (!pending || closed) continue;
            if (PolicyReminder.enabledDate(activity, item.address()) != null) {
                button("마감 알림 끄기", () -> { PolicyReminder.cancel(activity, item.address()); QuarterlyReminder.oneTimeChanged(activity, item.address()); refresh(); });
            } else if (!facts.optBoolean("unavailable") && PolicyReminder.schedulable(deadline)) {
                button("마감 전날 알림 받기", () -> askPermission(() -> enableReminder(item, deadline)));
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
    private void askPermission(Runnable action) {
        if (android.os.Build.VERSION.SDK_INT >= 33 && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            onPermissionGranted = action;
            permission.launch(Manifest.permission.POST_NOTIFICATIONS);
            return;
        }
        action.run();
    }
    private void enableReminder(Entry item, String deadline) {
        JSONObject latest = facts(item.address());
        if (!contains(item.address()) || !ReminderWindow.canUseDate(deadline, latest.optString("deadline"), PolicyApplicationStatus.closed(item.address(), latest))
            || !PolicyReminder.schedule(activity, item.address(), deadline))
            Toast.makeText(activity, "알림 설정과 마감일을 확인해 주세요.", Toast.LENGTH_LONG).show();
        else QuarterlyReminder.oneTimeChanged(activity, item.address());
        refresh();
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
    private Button button(String label, Runnable action) {
        Button button = new Button(activity);
        button.setText(label);
        button.setAllCaps(false);
        button.setOnClickListener(view -> action.run());
        rows.addView(button, new LinearLayout.LayoutParams(-1, -2));
        return button;
    }
}
