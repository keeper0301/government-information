package com.keepioo.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class PolicyDigestJob extends JobService {
    static final String CHANNEL = "new_policy";
    private JobParameters current;

    @Override public boolean onStartJob(JobParameters job) {
        var state = PolicyDigestSettings.prefs(this);
        long enabled = state.getLong("enabled", 0);
        if (enabled == 0 || !PolicyDigestSettings.allowed(this)
            || !PolicyDigestTime.due(System.currentTimeMillis(), state.getLong("checked", 0))) return false;
        String area = state.getString("area", "");
        String topic = state.getString("topic", "");
        current = job;
        new Thread(() -> {
            try {
                JSONObject data = fetch(area, topic);
                new Handler(Looper.getMainLooper()).post(() -> complete(job, enabled, data));
            } catch (Exception error) {
                // 연결 실패 시 다음 실행에서 다시 확인하도록 마지막 검사 시각을 유지합니다.
                new Handler(Looper.getMainLooper()).post(() -> complete(job, enabled, null));
            }
        }).start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters job) {
        if (current == job) current = null;
        return false;
    }

    private JSONObject fetch(String area, String topic) throws Exception {
        Uri.Builder url = Uri.parse(PolicyLinks.SITE + "/api/app-policy-updates").buildUpon()
            .appendQueryParameter("region", area);
        if (!"전체 분야".equals(topic)) url.appendQueryParameter("category", topic);
        var connection = (HttpsURLConnection) new java.net.URL(url.build().toString()).openConnection();
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(8000);
        connection.setInstanceFollowRedirects(false);
        try {
            if (connection.getResponseCode() != 200) throw new java.io.IOException();
            try (var reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                String line = reader.readLine();
                if (line == null || line.length() > 4096) throw new java.io.IOException();
                JSONObject data = new JSONObject(line);
                if (!data.has("latest")) throw new java.io.IOException();
                return data;
            }
        } finally { connection.disconnect(); }
    }

    private void complete(JobParameters job, long enabled, JSONObject data) {
        if (current != job) return;
        current = null;
        try {
            var state = PolicyDigestSettings.prefs(this);
            long now = System.currentTimeMillis();
            // 응답을 기다리는 동안 사용자가 끄거나 조건을 바꾼 경우 이전 응답은 버립니다.
            if (data == null || enabled != state.getLong("enabled", 0) || !PolicyDigestSettings.allowed(this)
                || !PolicyDigestTime.due(now, state.getLong("checked", 0))) return;
            var edit = state.edit();
            if (!data.isNull("latest")) {
                JSONObject item = data.getJSONObject("latest");
                long created = item.getLong("created");
                String id = item.getString("id");
                Object rawTitle = item.opt("title");
                if (!PolicyDigestTime.valid(rawTitle, created, now)) return;
                String title = ((String) rawTitle).trim();
                if (!UUID.fromString(id).toString().equalsIgnoreCase(id)) return;
                if (PolicyDigestTime.fresh(created, enabled, state.getLong("sent", 0), now)
                    && !id.equals(state.getString("lastId", ""))) {
                    send(job.getJobId(), title, id);
                    edit.putLong("sent", created).putString("lastId", id);
                }
            }
            edit.putLong("checked", now).apply();
        } catch (org.json.JSONException | IllegalArgumentException | SecurityException error) {
            // 비정상 응답이나 권한 변경은 정상 처리로 기록하지 않습니다.
        } finally { jobFinished(job, false); }
    }

    private void send(int number, String title, String id) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        Intent link = new Intent(this, MainActivity.class).setAction(Intent.ACTION_VIEW)
            .setData(Uri.parse(PolicyLinks.SITE + "/welfare/" + id));
        var tap = PendingIntent.getActivity(this, number, link, PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "새 정책 알림", NotificationManager.IMPORTANCE_DEFAULT));
            builder = new Notification.Builder(this, CHANNEL);
        } else builder = new Notification.Builder(this);
        manager.notify(number, builder.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("관심 조건에 새 정책이 있어요").setContentText(title)
            .setContentIntent(tap).setAutoCancel(true).build());
    }
}
