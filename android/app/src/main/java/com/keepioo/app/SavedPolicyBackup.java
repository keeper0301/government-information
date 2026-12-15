package com.keepioo.app;

import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.Toast;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class SavedPolicyBackup {
    private static final int MAX_BYTES = 1024 * 1024;
    private final MainActivity activity;
    private final SharedPreferences saved;
    private final SharedPreferences details;
    private final Runnable refresh;
    private final ActivityResultLauncher<String> createDocument;
    private final ActivityResultLauncher<String[]> openDocument;
    private boolean busy;

    private record Item(String title, int stage) {}

    SavedPolicyBackup(MainActivity activity, SharedPreferences saved, SharedPreferences details, Runnable refresh) {
        this.activity = activity;
        this.saved = saved;
        this.details = details;
        this.refresh = refresh;
        createDocument = activity.registerForActivityResult(
            new ActivityResultContracts.CreateDocument("application/json"), this::write);
        openDocument = activity.registerForActivityResult(
            new ActivityResultContracts.OpenDocument(), this::read);
    }

    void exportFile() {
        if (!busy) createDocument.launch("키피오-저장함.json");
    }

    void importFile() {
        if (!busy) openDocument.launch(new String[] {"application/json", "application/octet-stream"});
    }

    private void write(Uri uri) {
        if (uri == null || busy) return;
        busy = true;
        new Thread(() -> {
            try {
                JSONArray items = new JSONArray();
                for (var entry : saved.getAll().entrySet()) {
                    String address = PolicyLinks.detail(entry.getKey());
                    if (address == null || !(entry.getValue() instanceof String title)) continue;
                    items.put(new JSONObject().put("address", address).put("title", title)
                        .put("stage", PolicyApplicationStatus.selected(details, entry.getKey()))
                        .put("applied", details.getBoolean(PolicyApplicationStatus.key(entry.getKey()), false)));
                }
                byte[] data = new JSONObject().put("version", 1).put("policies", items)
                    .toString().getBytes(StandardCharsets.UTF_8);
                if (data.length > MAX_BYTES) throw new java.io.IOException();
                try (OutputStream output = activity.getContentResolver().openOutputStream(uri, "wt")) {
                    if (output == null) throw new java.io.IOException();
                    output.write(data);
                }
                activity.runOnUiThread(() -> finish("저장한 정책 " + items.length() + "건을 백업했어요."));
            } catch (Exception error) {
                activity.runOnUiThread(() -> finish("백업 파일을 저장할 수 없어요."));
            }
        }).start();
    }

    private void read(Uri uri) {
        if (uri == null || busy) return;
        busy = true;
        new Thread(() -> {
            try (InputStream input = activity.getContentResolver().openInputStream(uri)) {
                if (input == null) throw new java.io.IOException();
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] bytes = new byte[8192];
                int count;
                while ((count = input.read(bytes)) != -1) {
                    if (buffer.size() + count > MAX_BYTES) throw new java.io.IOException();
                    buffer.write(bytes, 0, count);
                }
                Map<String, Item> items = parse(new String(buffer.toByteArray(), StandardCharsets.UTF_8));
                activity.runOnUiThread(() -> merge(items));
            } catch (Exception error) {
                activity.runOnUiThread(() -> finish("키피오 저장함 백업 파일을 읽을 수 없어요."));
            }
        }).start();
    }

    private static Map<String, Item> parse(String raw) throws JSONException {
        JSONObject backup = new JSONObject(raw);
        if (backup.optInt("version") != 1) throw new JSONException("지원하지 않는 백업 버전");
        JSONArray policies = backup.getJSONArray("policies");
        Map<String, Item> items = new LinkedHashMap<>();
        for (int i = 0; i < policies.length(); i++) {
            JSONObject item = policies.getJSONObject(i);
            String address = PolicyLinks.detail(item.getString("address"));
            String title = item.getString("title").trim();
            if (address == null || title.isEmpty()) throw new JSONException("잘못된 정책 항목");
            items.putIfAbsent(address, new Item(title, ApplicationStage.read(item.optInt("stage", -1), item.getBoolean("applied"))));
        }
        return items;
    }

    private void merge(Map<String, Item> items) {
        if (activity.isDestroyed()) return;
        var savedEdit = saved.edit();
        var detailsEdit = details.edit();
        int added = 0;
        for (var entry : items.entrySet()) {
            String address = entry.getKey();
            // 같은 정책은 이 기기의 제목과 신청 상태를 우선합니다.
            if (saved.contains(address)) continue;
            savedEdit.putString(address, entry.getValue().title());
            PolicyApplicationStatus.write(detailsEdit, address, entry.getValue().stage());
            added++;
        }
        detailsEdit.apply();
        savedEdit.apply();
        refresh.run();
        finish(added + "건을 복원했어요. 이미 저장된 " + (items.size() - added) + "건은 건너뛰었어요.");
    }

    private void finish(String message) {
        busy = false;
        if (!activity.isDestroyed()) Toast.makeText(activity, message, Toast.LENGTH_LONG).show();
    }
}
