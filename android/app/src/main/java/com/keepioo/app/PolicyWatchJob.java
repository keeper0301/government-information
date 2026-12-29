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

    static SharedPreferences watches(Context context) { return context.getSharedPreferences(CHANNEL, MODE_PRIVATE); }

    static boolean enable(Context context, String link) {
        if (PolicyLinks.compareType(link) == null || !allowed(context)) return false;
        var store = watches(context);
        // 첫 성공 응답을 비교 기준으로 삼고 이전 요청과 구분합니다.
        store.edit().putString(link, UUID.randomUUID().toString()).apply();
        if (ensure(context)) return true;
        store.edit().remove(link).apply();
        return false;
    }

    static boolean ensure(Context context) {
        try {
            var scheduler = context.getSystemService(JobScheduler.class);
            var service = new ComponentName(context, PolicyWatchJob.class);
            if (scheduler.getPendingJob(JOB) != null || scheduler.schedule(new JobInfo.Builder(JOB, service)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(12 * 3600000L)
                .setPersisted(true).build()) == JobScheduler.RESULT_SUCCESS) return true;
        } catch (RuntimeException ignored) { /* 예약 실패 시 선택 표시를 되돌립니다. */ }
        return false;
    }

    static void disable(Context context, String link) {
        var store = watches(context);
        if (!store.contains(link)) return;
        store.edit().remove(link).apply();
        context.getSystemService(NotificationManager.class).cancel(link, JOB);
        stopIfUnused(context);
    }

    static void stopIfUnused(Context context) {
        if (!QuarterlyReminder.enabled(context) && watches(context).getAll().isEmpty())
            context.getSystemService(JobScheduler.class).cancel(JOB);
    }

    private static boolean allowed(Context context) {
        var manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        var channel = manager.getNotificationChannel(CHANNEL);
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    @Override public boolean onStartJob(JobParameters job) {
        boolean changes = allowed(this);
        String linkToCheck = QuarterlyReminder.owner(this);
        String token = QuarterlyReminder.token(this);
        if (!changes && token.isEmpty()) return false;
        active = job;
        Handler main = new Handler(Looper.getMainLooper());
        var targets = QuarterlySchedule.targets(changes ? watches(this).getAll() : Collections.emptyMap(), linkToCheck);
        new Thread(() -> {
            for (var item : targets.entrySet()) {
                if (active != job) return;
                String link = item.getKey(), before = item.getValue();
                if (PolicyLinks.compareType(link) == null) continue;
                try {
                    long reservation = PolicyReminder.reservation(this, link);
                    String saved = details().getString(link, null);
                    JSONObject data = fetch(link);
                    String after = data.getString("schedule") + ":" + data.getString("amount") + ":" + data.getString("conditions");
                    if (!after.matches("[a-f0-9]{64}(:[a-f0-9]{64}){2}")) continue;
                    main.post(() -> {
                        if (active != job) return;
                        if (link.equals(linkToCheck) && !token.isEmpty()) QuarterlyReminder.accept(this, link, token, data);
                        if (before == null || !ReminderWindow.sameReservation(reservation, PolicyReminder.reservation(this, link))) return;
                        long cutoff = data.has("closesAt") && data.isNull("closesAt") ? 0 : data.optLong("closesAt", -1);
                        compare(job, link, before, after, saved, data.optString("deadline"), cutoff,
                            Boolean.TRUE.equals(data.opt("closed")) && data.has("deadline") && data.isNull("deadline"));
                    });
                } catch (FileNotFoundException missing) {
                    if (link.equals(linkToCheck)) main.post(() -> {
                        if (active == job && QuarterlySchedule.matches(token, QuarterlyReminder.token(this)))
                            QuarterlyReminder.stop(this);
                    });
                } catch (Exception ignored) { /* 일시 통신 실패 시 예약과 비교값을 보존합니다. */ }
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

    private SharedPreferences details() { return getSharedPreferences("policy_shelf_details", MODE_PRIVATE); }

    static JSONObject fetch(String link) throws Exception {
        var url = Uri.parse(PolicyLinks.SITE + "/api/app-policy-updates/change").buildUpon()
            .appendQueryParameter("path", Uri.parse(link).getPath()).appendQueryParameter("includeTime", "1").build();
        var connection = (HttpsURLConnection) new java.net.URL(url.toString()).openConnection();
        connection.setConnectTimeout(6000);
        connection.setReadTimeout(6000);
        connection.setInstanceFollowRedirects(false);
        try {
            int status = connection.getResponseCode();
            if (status == 404 || status == 410) throw new FileNotFoundException();
            if (status != 200) throw new IOException();
            try (var reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                return new JSONObject(reader.readLine());
            }
        } finally { connection.disconnect(); }
    }

    private String updateDeadline(String link, String saved, String next, long cutoff) {
        String current = details().getString(link, null);
        if (saved == null || current == null) return null;
        try {
            JSONObject facts = new JSONObject(current);
            // 예전 저장본에는 마감일이 없거나 비어 있습니다. 확인 중 바뀐 저장본은 그대로 둡니다.
            JSONObject original = new JSONObject(saved);
            String old = original.isNull("deadline") ? null : original.optString("deadline");
            String date = facts.isNull("deadline") ? null : facts.optString("deadline");
            String enabled = PolicyReminder.enabledDate(this, link);
            if (facts.optBoolean("closed") || facts.optBoolean("unavailable") || !saved.equals(current)) return null;
            boolean changed = ReminderWindow.canRefresh(old, date, next, saved.equals(current), enabled != null);
            boolean timed = ReminderWindow.validTime(next, cutoff);
            // 날짜가 같으면 시각만 보완합니다. 알림 예약과 신청 단계는 그대로 둡니다.
            if (!changed && (!next.equals(date) || !ReminderWindow.replaceTime(date,
                facts.optLong("closesAt", 0), cutoff))) return null;
            if (timed) facts.put("closesAt", cutoff);
            else facts.remove("closesAt");
            details().edit().putString(link, facts.put("deadline", next).toString()).apply();
            PolicyWidget.refresh(this);
            if (!changed) return null;
            if (old == null || old.isEmpty() || !old.equals(PolicyReminder.enabledDate(this, link))) return null;
            return PolicyReminder.checkChange(this, link, facts);
        } catch (org.json.JSONException ignored) { return null; }
    }

    // 날짜가 비었거나 조회가 실패한 것만으로는 예약을 취소하지 않습니다.
    private String closeVerified(String link, String saved) {
        if (saved == null || !saved.equals(details().getString(link, null))) return null;
        try {
            JSONObject facts = new JSONObject(saved);
            String deadline = facts.optString("deadline", "");
            if (!ReminderWindow.verifiedClosure(link, deadline)) return null;
            facts.put("closed", true).put("deadline", JSONObject.NULL);
            details().edit().putString(link, facts.toString()).apply();
            PolicyWidget.refresh(this);
            if (!deadline.equals(PolicyReminder.enabledDate(this, link))) return null;
            return PolicyReminder.checkChange(this, link, facts);
        } catch (org.json.JSONException ignored) { return null; }
    }

    private void compare(JobParameters job, String link, String before, String after, String saved, String deadline, long cutoff, boolean closed) {
        if (active != job || !before.equals(watches(this).getString(link, null)) || !allowed(this)) return;
        if (!getSharedPreferences("saved_policies", MODE_PRIVATE).contains(link)) {
            disable(this, link);
            return;
        }
        String reminder = closed ? closeVerified(link, saved) : updateDeadline(link, saved, deadline, cutoff);
        if (before.equals(after) && reminder == null) return;
        String[] old = before.split(":"), next = after.split(":");
        if (old.length == 3 || reminder != null) {
            var labels = new String[]{"일정", "지원 내용", "신청 조건·서류"};
            var changed = new ArrayList<String>();
            if (reminder != null) changed.add(reminder);
            for (int i = 0; i < labels.length && old.length == 3; i++) if (!old[i].equals(next[i])) changed.add(labels[i]);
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
