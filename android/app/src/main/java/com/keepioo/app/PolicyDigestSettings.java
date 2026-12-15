package com.keepioo.app;

import android.Manifest;
import android.app.NotificationManager;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.widget.ArrayAdapter;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import androidx.appcompat.app.AlertDialog;
import java.util.Arrays;
import java.util.function.Consumer;

final class PolicyDigestSettings {
    private static final int JOB = 121509;
    private static final String[] AREAS = {"전국", "서울", "경기", "인천", "강원", "충북", "충남", "세종", "대전",
        "전북", "전남광주통합특별시", "경북", "경남", "대구", "울산", "부산", "제주"};
    private static final String[] TOPICS = {"전체 분야", "생계", "의료", "양육", "교육", "취업", "주거", "문화",
        "창업", "농림축산어업", "생활", "경영", "기술", "수출", "내수", "인력", "기타"};

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("policy_digest", Context.MODE_PRIVATE);
    }

    static boolean allowed(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return false;
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        var channel = manager.getNotificationChannel(PolicyDigestJob.CHANNEL);
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static String label(Context context) {
        var state = prefs(context);
        if (!state.contains("enabled")) return "새 정책 알림 설정";
        if (!allowed(context)) return "새 정책 알림 · 휴대폰 설정 확인";
        return "새 정책 알림 · " + state.getString("area", "") + " · " + state.getString("topic", "");
    }

    static void show(MainActivity activity, Consumer<Runnable> ask, Runnable refresh) {
        var state = prefs(activity);
        LinearLayout form = new LinearLayout(activity);
        form.setOrientation(LinearLayout.VERTICAL);
        int edge = (int) (24 * activity.getResources().getDisplayMetrics().density);
        form.setPadding(edge, edge / 2, edge, 0);
        TextView note = new TextView(activity);
        note.setText("선택한 지역과 분야로 새 정책을 확인합니다. 전국 공통 정책을 포함해 최근 7일 중 새로 등록된 한 건을 오전 9시 이후 하루 한 번까지 알려드려요. 절전 설정에 따라 늦어질 수 있습니다.");
        form.addView(note);
        Spinner area = add(form, "지역", AREAS, state.getString("area", "전국"));
        Spinner topic = add(form, "분야", TOPICS, state.getString("topic", TOPICS[0]));
        var dialog = new AlertDialog.Builder(activity).setTitle("새 정책 알림").setView(form)
            .setNegativeButton("취소", null)
            .setPositiveButton(state.contains("enabled") ? "변경 저장" : "알림 켜기", (d, which) ->
                ask.accept(() -> {
                    if (!allowed(activity)) {
                        Toast.makeText(activity, "휴대폰 설정에서 키피오의 새 정책 알림을 허용해 주세요.", Toast.LENGTH_LONG).show();
                        return;
                    }
                    JobInfo job = new JobInfo.Builder(JOB, new ComponentName(activity, PolicyDigestJob.class))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setPersisted(true).setPeriodic(3 * 3600000L).build();
                    if (activity.getSystemService(JobScheduler.class).schedule(job) != JobScheduler.RESULT_SUCCESS) {
                        Toast.makeText(activity, "알림을 예약하지 못했습니다.", Toast.LENGTH_LONG).show();
                        return;
                    }
                    String region = area.getSelectedItem().toString();
                    String category = topic.getSelectedItem().toString();
                    if (!region.equals(state.getString("area", "")) || !category.equals(state.getString("topic", ""))) {
                        state.edit().putString("area", region).putString("topic", category)
                            .putLong("enabled", System.currentTimeMillis()).apply();
                    }
                    refresh.run();
                }));
        if (state.contains("enabled")) dialog.setNeutralButton("알림 끄기", (d, which) -> {
            clearSelection(state);
            activity.getSystemService(JobScheduler.class).cancel(JOB);
            activity.getSystemService(NotificationManager.class).cancel(JOB);
            refresh.run();
        });
        dialog.show();
    }

    static void clearSelection(SharedPreferences state) {
        // 같은 날 다시 켜도 두 번 알리지 않도록 마지막 확인 시각만 남깁니다.
        long checked = state.getLong("checked", 0);
        state.edit().clear().putLong("checked", checked).apply();
    }

    private static Spinner add(LinearLayout form, String name, String[] options, String value) {
        Spinner field = new Spinner(form.getContext());
        field.setContentDescription(name);
        field.setAdapter(new ArrayAdapter<>(form.getContext(), android.R.layout.simple_dropdown_item_1line, options));
        field.setSelection(Math.max(0, Arrays.asList(options).indexOf(value)));
        form.addView(field);
        return field;
    }
}
