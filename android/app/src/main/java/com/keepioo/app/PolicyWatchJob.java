package com.keepioo.app;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class PolicyWatchJob extends JobService {
    private static final int JOB = 121516;
    private static final String CHANNEL = "policy_changes";
    private volatile JobParameters active;

    static SharedPreferences watches(Context context) {
        return context.getSharedPreferences(CHANNEL, MODE_PRIVATE);
    }

    static boolean enable(Context context, String link) {
        if (PolicyLinks.compareType(link) == null || !allowed(context)) return false;
        var store = watches(context);
        // 첫 성공 응답을 비교 기준으로 삼고 이전 요청과 구분합니다.
        store.edit().putString(link, UUID.randomUUID().toString()).apply();
        try {
            var scheduler = context.getSystemService(JobScheduler.class);
            var service = new ComponentName(context, PolicyWatchJob.class);
            if (scheduler.getPendingJob(JOB) != null || scheduler.schedule(new JobInfo.Builder(JOB, service)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(12 * 3600000L)
                .setPersisted(true).build()) == JobScheduler.RESULT_SUCCESS) return true;
        } catch (RuntimeException ignored) { /* 예약 실패 시 선택 표시를 되돌립니다. */ }
        store.edit().remove(link).apply();
        return false;
    }

    static void disable(Context context, String link) {
        var store = watches(context);
        if (!store.contains(link)) return;
        store.edit().remove(link).apply();
        context.getSystemService(NotificationManager.class).cancel(link, JOB);
        if (store.getAll().isEmpty()) context.getSystemService(JobScheduler.class).cancel(JOB);
    }

    private static boolean allowed(Context context) {
        var manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        var channel = manager.getNotificationChannel(CHANNEL);
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    @Override public boolean onStartJob(JobParameters job) {
        if (!allowed(this)) return false;
        active = job;
        Handler main = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            for (var item : watches(this).getAll().entrySet()) {
                if (active != job) return;
                String link = item.getKey();
                if (PolicyLinks.compareType(link) == null || !(item.getValue() instanceof String before)) continue;
                try {
                    String after = fetch(link);
                    main.post(() -> compare(job, link, before, after));
                } catch (Exception ignored) { /* 통신 오류는 변경으로 안내하지 않습니다. */ }
            }
            main.post(() -> {
                if (active != job) return;
                active = null;
                jobFinished(job, false);
            });
        }).start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters job) {
        if (active == job) active = null;
        return false;
    }

    private String fetch(String link) throws Exception {
        var url = Uri.parse(PolicyLinks.SITE + "/api/app-policy-updates/change").buildUpon()
            .appendQueryParameter("path", Uri.parse(link).getPath()).build();
        var connection = (HttpsURLConnection) new java.net.URL(url.toString()).openConnection();
        connection.setConnectTimeout(6000);
        connection.setReadTimeout(6000);
        connection.setInstanceFollowRedirects(false);
        try {
            if (connection.getResponseCode() != 200) throw new IOException();
            try (var reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                JSONObject data = new JSONObject(reader.readLine());
                String result = data.getString("schedule") + ":" + data.getString("amount") + ":" + data.getString("conditions");
                if (!result.matches("[a-f0-9]{64}(:[a-f0-9]{64}){2}")) throw new IOException();
                return result;
            }
        } finally { connection.disconnect(); }
    }

    private void compare(JobParameters job, String link, String before, String after) {
        if (active != job || !before.equals(watches(this).getString(link, null)) || !allowed(this)) return;
        if (!getSharedPreferences("saved_policies", MODE_PRIVATE).contains(link)) {
            disable(this, link);
            return;
        }
        if (before.equals(after)) return;
        String[] old = before.split(":"), next = after.split(":");
        if (old.length == 3) {
            var labels = new String[]{"일정", "지원 내용", "신청 조건·서류"};
            var changed = new ArrayList<String>();
            for (int i = 0; i < labels.length; i++) if (!old[i].equals(next[i])) changed.add(labels[i]);
            var manager = getSystemService(NotificationManager.class);
            var open = new Intent(this, MainActivity.class).setAction(Intent.ACTION_VIEW).setData(Uri.parse(link));
            var tap = PendingIntent.getActivity(this, JOB, open, PendingIntent.FLAG_IMMUTABLE);
            if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(
                new NotificationChannel(CHANNEL, "저장 정책 변경", NotificationManager.IMPORTANCE_DEFAULT));
            var builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
            try {
                manager.notify(link, JOB, builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setVisibility(Notification.VISIBILITY_PRIVATE).setContentTitle("저장한 공고의 안내가 바뀌었어요")
                    .setContentText(String.join(", ", changed) + " · 원문 확인하기")
                    .setContentIntent(tap).setAutoCancel(true).build());
            } catch (SecurityException ignored) { return; }
        }
        watches(this).edit().putString(link, after).apply();
    }
}
