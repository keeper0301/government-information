package com.keepioo.app;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import java.util.UUID;
import org.json.JSONObject;
import static com.keepioo.app.QuarterlySchedule.*;

public final class QuarterlyReminder extends BroadcastReceiver {
    private static final String ACTION = "com.keepioo.app.QUARTERLY";
    private static final int ID = 122727;
    static final Selection selection = new Selection();

    static String period(Context c, String link) {
        if (!supported(link) || !enabled(c)) return null;
        return summary(prefs(c).getString("dates", ""), ApplicationStage.today(System.currentTimeMillis()));
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("quarterly_rice_2027", Context.MODE_PRIVATE);
    }

    static String token(Context c) { return prefs(c).getString("token", ""); }
    static String owner(Context c) { return prefs(c).getString("link", ""); }
    static boolean enabled(Context c) { return supported(owner(c)); }

    private static boolean saved(Context c, String link) {
        return c.getSharedPreferences("saved_policies", Context.MODE_PRIVATE).contains(link);
    }

    // 1회 알림이 먼저 발송되어 예약이 지워져도 그 날짜를 다시 발송하지 않습니다.
    static void oneTimeChanged(Context c, String link) {
        if (!supported(link) || !enabled(c)) return;
        String first = PolicyReminder.enabledDate(c, MAIN);
        String other = PolicyReminder.enabledDate(c, OLD);
        prefs(c).edit().putString("once", first != null ? first : other).apply();
        arm(c);
    }

    static void stageChanged(Context c, String link, int choice) {
        if (!supported(link)) return;
        String day = ApplicationStage.applied(choice) ? ApplicationStage.today(System.currentTimeMillis()) : "";
        prefs(c).edit().putString("applied", day).apply();
        if (enabled(c)) oneTimeChanged(c, link);
    }

    static void removed(Context c, String link) {
        if (!supported(link)) return;
        selection.invalidate();
        String other = link.equals(OLD) ? MAIN : OLD;
        if (!saved(c, other)) {
            stop(c);
            prefs(c).edit().remove("applied").apply();
        } else if (enabled(c)) {
            if (link.equals(owner(c))) prefs(c).edit().putString("link", other)
                .putString("token", UUID.randomUUID().toString()).apply();
            oneTimeChanged(c, link);
        }
    }

    static void stop(Context c) {
        selection.invalidate();
        prefs(c).edit().remove("token").remove("link").remove("dates").remove("once").apply();
        cancelAlarm(c);
        c.getSystemService(NotificationManager.class).cancel(ID);
        PolicyWatchJob.stopIfUnused(c);
    }

    // 사용자 선택 후 최초 조회와 정기 조회가 같은 검증을 거칩니다.
    static boolean accept(Context c, String link, String request, JSONObject data) {
        boolean initial = request.isEmpty();
        if (!supported(link) || !saved(c, link) || !token(c).equals(request)) return false;
        JSONObject periods = data.optJSONObject("quarterly");
        if (data.optBoolean("closed") || periods == null) {
            if (!initial && (data.optBoolean("closed") || data.has("schedule"))) stop(c);
            return false;
        }
        if (!periods.has("current") || !periods.has("next")) return false;
        if (periods.isNull("current") && periods.isNull("next")) {
            if (!initial) stop(c);
            return false;
        }
        String dates = "";
        for (String key : new String[]{"current", "next"}) {
            if (periods.isNull(key)) continue;
            JSONObject value = periods.optJSONObject(key);
            if (value == null) return false;
            dates += (dates.isEmpty() ? "" : ",") + value.optString("start") + "," + value.optString("end");
        }
        if (summary(dates, ApplicationStage.today(System.currentTimeMillis())) == null) {
            if (!initial) stop(c);
            return false;
        }
        var editor = prefs(c).edit().putString("dates", dates);
        if (initial) {
            if (!PolicyReminder.permitted(c) || !PolicyWatchJob.ensure(c)) return false;
            editor.putString("link", link).putString("token", UUID.randomUUID().toString())
                .putLong("through", System.currentTimeMillis());
        }
        editor.apply();
        if (initial) oneTimeChanged(c, link);
        else arm(c);
        return enabled(c);
    }

    private static Event next(Context c) {
        var p = prefs(c);
        return upcoming(p.getString("dates", ""), System.currentTimeMillis(), p.getLong("through", 0),
            p.getString("applied", ""), p.getString("once", ""));
    }

    private static PendingIntent alarm(Context c, int flags) {
        Intent i = new Intent(c, QuarterlyReminder.class).setAction(ACTION).putExtra("token", token(c));
        return PendingIntent.getBroadcast(c, ID, i, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void cancelAlarm(Context c) {
        PendingIntent existing = alarm(c, PendingIntent.FLAG_NO_CREATE);
        if (existing != null) {
            c.getSystemService(AlarmManager.class).cancel(existing);
            existing.cancel();
        }
    }

    private static void arm(Context c) {
        Event event = next(c);
        if (event == null) {
            cancelAlarm(c);
            return;
        }
        try {
            c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,
                Math.max(System.currentTimeMillis(), event.time()), alarm(c, PendingIntent.FLAG_UPDATE_CURRENT));
        } catch (RuntimeException error) { stop(c); }
    }

    @Override public void onReceive(Context c, Intent intent) {
        if (!enabled(c)) return;
        if (!saved(c, owner(c))) { stop(c); return; }
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            PolicyWatchJob.ensure(c);
            arm(c);
            return;
        }
        if (!ACTION.equals(action) || !matches(intent.getStringExtra("token"), token(c))) return;
        Event event = next(c);
        if (event != null && event.time() <= System.currentTimeMillis()) {
            prefs(c).edit().putLong("through", event.time()).apply();
            if (PolicyReminder.permitted(c)) show(c, event);
        }
        arm(c);
    }

    private static void show(Context c, Event event) {
        var manager = c.getSystemService(NotificationManager.class);
        String channel = "policy_deadline";
        if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(
            new NotificationChannel(channel, "정책 마감 알림", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(c, MainActivity.class).setAction(Intent.ACTION_VIEW).setData(Uri.parse(owner(c)));
        var builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, channel) : new Notification.Builder(c);
        try {
            manager.notify(ID, builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(event.opening() ? "포천 쌀 지원사업 신청 시작" : "포천 쌀 지원사업 내일 마감")
                .setContentText("신청 기한 " + event.deadline() + " · 공식 공고에서 확인하세요")
                .setContentIntent(PendingIntent.getActivity(c, ID, open, PendingIntent.FLAG_IMMUTABLE))
                .setAutoCancel(true).build());
        } catch (SecurityException ignored) { /* 발송 직전에 권한을 해제한 경우입니다. */ }
    }
}
