package com.keepioo.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

public final class PolicyReminder extends BroadcastReceiver {
    private static final String CHANNEL = "policy_deadline";
    private static final String DEADLINE = "deadline";
    private static final String DELIVER = "com.keepioo.app.POLICY_DEADLINE";

    static boolean permitted(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if ((Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) || !manager.areNotificationsEnabled()) return false;
        return !channelBlocked(manager);
    }

    static Intent settingsIntent(Context context) {
        return settingsIntent(context, CHANNEL);
    }

    // 휴대폰 전체 알림이 꺼져 있으면 앱 설정을, 특정 알림만 꺼져 있으면 해당 항목을 엽니다.
    static Intent settingsIntent(Context context, String channelId) {
        if (Build.VERSION.SDK_INT < 26) return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", context.getPackageName(), null));
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        Intent settings = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
        var channel = manager.getNotificationChannel(channelId);
        if (manager.areNotificationsEnabled() && channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) {
            settings.setAction(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_CHANNEL_ID, channelId);
        }
        return settings;
    }

    private static boolean channelBlocked(NotificationManager manager) {
        if (Build.VERSION.SDK_INT < 26) return false;
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE;
    }

    static String enabledDate(Context context, String address) {
        return store(context).getString(address, null);
    }

    // 이전 버전에서 만든 알림은 0으로 읽어 기존 예약을 유지합니다.
    static long reservation(Context context, String address) {
        return store(context).getLong("예약번호:" + address, 0L);
    }

    // 기존 예약만 이동합니다. 사용자가 꺼 둔 알림은 새로 만들지 않습니다.
    static String checkChange(Context context, String address, org.json.JSONObject data) {
        String enabled = enabledDate(context, address);
        String date = data.isNull("deadline") ? null : data.optString("deadline");
        boolean closed = data.optBoolean("closed") || ReminderWindow.verifiedClosure(address, enabled);
        var action = ReminderWindow.action(enabled, date, closed);
        if (action == ReminderWindow.Action.KEEP) return null;
        if (action == ReminderWindow.Action.MOVE && schedule(context, address, date))
            return "마감 알림을 " + date + " 전날로 변경했습니다.";
        // 이미 알림 시각이 지난 경우에도 옛 날짜로 보내지 않습니다.
        cancel(context, address);
        return "마감일 변경으로 기존 알림 취소";
    }

    // 권한 요청 후나 앱 업데이트 이후에도 저장함의 최신 신청 상태를 다시 읽습니다.
    private static boolean pending(Context context, String address) {
        var details = context.getSharedPreferences("policy_shelf_details", Context.MODE_PRIVATE);
        return ApplicationStage.allowsReminder(PolicyApplicationStatus.selected(details, address));
    }

    static boolean schedule(Context context, String address, String deadline) {
        long time = reminderTime(deadline);
        if (ReminderWindow.verifiedClosure(address, deadline)) return false;
        if (time <= System.currentTimeMillis() || !pending(context, address) || !permitted(context)) return false;
        // 같은 날짜로 다시 예약해도 조회 중인 이전 예약과 구분합니다.
        store(context).edit().putString(address, deadline)
            .putLong("예약번호:" + address, android.os.SystemClock.elapsedRealtimeNanos()).apply();
        register(context, address, deadline, time);
        return true;
    }

    static boolean schedulable(String date) {
        return reminderTime(date) > System.currentTimeMillis();
    }

    static void cancel(Context context, String address) {
        store(context).edit().remove(address).remove("예약번호:" + address).apply();
        PendingIntent existing = alarm(context, address, null, PendingIntent.FLAG_NO_CREATE);
        if (existing != null) {
            context.getSystemService(AlarmManager.class).cancel(existing);
            existing.cancel();
        }
        context.getSystemService(NotificationManager.class).cancel(address, 1);
    }

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("policy_reminders", Context.MODE_PRIVATE);
    }

    private static long reminderTime(String value) {
        if (value == null || !value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) return -1;
        TimeZone korea = TimeZone.getTimeZone("Asia/Seoul");
        SimpleDateFormat parser = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        parser.setLenient(false);
        parser.setTimeZone(korea);
        Date date = parser.parse(value, new ParsePosition(0));
        if (date == null) return -1;
        Calendar time = Calendar.getInstance(korea);
        time.setTime(date);
        time.add(Calendar.DAY_OF_MONTH, -1);
        time.set(Calendar.HOUR_OF_DAY, 9);
        return time.getTimeInMillis();
    }

    private static PendingIntent alarm(Context context, String address, String date, int flag) {
        Intent delivery = new Intent(context, PolicyReminder.class).setAction(DELIVER)
            .setData(Uri.parse(address)).putExtra(DEADLINE, date);
        return PendingIntent.getBroadcast(context, 0, delivery, flag | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void register(Context context, String address, String date, long time) {
        // 신청 알림은 기기가 허용하는 시점에 전달하며 정각 권한을 요청하지 않습니다.
        context.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,
            time, alarm(context, address, date, PendingIntent.FLAG_UPDATE_CURRENT));
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) {
            // 재부팅이나 업데이트로 놓친 알림은 아직 마감 전날일 때만 복구합니다.
            SharedPreferences saved = context.getSharedPreferences("saved_policies", Context.MODE_PRIVATE);
            for (var entry : store(context).getAll().entrySet()) {
                if (!(entry.getValue() instanceof String) || PolicyLinks.detail(entry.getKey()) == null) continue;
                String date = (String) entry.getValue();
                long time = ReminderWindow.restoreAt(reminderTime(date), System.currentTimeMillis());
                if (saved.contains(entry.getKey()) && time >= 0 && pending(context, entry.getKey())
                    && !ReminderWindow.verifiedClosure(entry.getKey(), date)) {
                    register(context, entry.getKey(), date, time);
                } else cancel(context, entry.getKey());
            }
            return;
        }
        if (!DELIVER.equals(intent.getAction())) return;
        String address = PolicyLinks.detail(intent.getDataString());
        String date = intent.getStringExtra(DEADLINE);
        if (address == null || date == null || !date.equals(enabledDate(context, address))) return;
        String title = context.getSharedPreferences("saved_policies", Context.MODE_PRIVATE).getString(address, null);
        long now = System.currentTimeMillis();
        long delivery = ReminderWindow.restoreAt(reminderTime(date), now);
        if (!permitted(context) || title == null || delivery < 0 || !pending(context, address)
            || ReminderWindow.verifiedClosure(address, date)) {
            cancel(context, address);
            return;
        }
        // 시계가 뒤로 바뀌어 발송 시각이 아직 남았다면 같은 예약을 복구합니다.
        if (delivery > now) {
            register(context, address, date, delivery);
            return;
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        Intent open = new Intent(context, MainActivity.class).setAction(Intent.ACTION_VIEW).setData(Uri.parse(address));
        PendingIntent tap = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "정책 마감 알림", NotificationManager.IMPORTANCE_DEFAULT));
            builder = new Notification.Builder(context, CHANNEL);
        } else builder = new Notification.Builder(context);
        manager.notify(address, 1, builder.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("내일 마감 예정인 정책")
            .setContentText(title + " · 변경 여부는 공식 공고에서 확인하세요")
            .setContentIntent(tap).setAutoCancel(true).build());
        store(context).edit().remove(address).remove("예약번호:" + address).apply();
    }
}
