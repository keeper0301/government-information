package com.keepioo.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.CalendarContract;
import android.widget.Toast;
import androidx.appcompat.app.AlertDialog;
import org.json.JSONObject;

final class PolicyApplicationStatus {
    static String key(String address) { return address + "#application-completed"; }
    private static String stageKey(String address) { return address + "#application-stage"; }

    static int selected(SharedPreferences details, String address) {
        return ApplicationStage.read(details.getInt(stageKey(address), -1), details.getBoolean(key(address), false));
    }

    static void write(SharedPreferences.Editor editor, String address, int stage) {
        editor.putInt(stageKey(address), stage).putBoolean(key(address), ApplicationStage.applied(stage));
    }

    static void clear(SharedPreferences details, String address) {
        details.edit().remove(address).remove(key(address)).remove(stageKey(address)).apply();
    }

    static String label(SharedPreferences details, String address) {
        return "내 신청 상태 · " + ApplicationStage.LABELS[selected(details, address)];
    }

    static void choose(Context context, SharedPreferences details, String address, Runnable refresh) {
        new AlertDialog.Builder(context)
            .setTitle("내 신청 상태 변경")
            .setSingleChoiceItems(ApplicationStage.LABELS, selected(details, address), (dialog, choice) -> {
                var editor = details.edit();
                write(editor, address, choice);
                editor.apply();
                if (!ApplicationStage.allowsReminder(choice)) PolicyReminder.cancel(context, address);
                QuarterlyReminder.stageChanged(context, address, choice);
                dialog.dismiss();
                refresh.run();
            })
            .setNegativeButton("취소", null)
            .show();
    }

    // 분기 알림은 첫 접수의 마감 여부와 무관하게 선택할 수 있습니다.
    static void quarterly(MainActivity activity, String link, java.util.function.Consumer<Runnable> ask, Runnable refresh) {
        if (QuarterlyReminder.enabled(activity)) {
            QuarterlyReminder.stop(activity);
            refresh.run();
            return;
        }
        new AlertDialog.Builder(activity).setTitle("포천 쌀 지원사업 분기 알림")
            .setMessage("2027년 접수 시작일과 마감 전날 한국 시간 오전 9시에 알려드립니다. 절전 상태에서는 늦어질 수 있습니다. 신청 완료한 분기는 마감 알림을 생략합니다. 같은 사업의 두 주소에 함께 적용되며 공고 주소를 키피오에 보내 하루 두 번 정도 일정을 확인합니다.")
            .setNegativeButton("취소", null)
            .setPositiveButton("알림 켜기", (dialog, which) -> {
                long request = QuarterlyReminder.selection.begin();
                ask.accept(() -> enableQuarterly(activity, link, request, refresh));
            }).show();
    }

    private static void enableQuarterly(MainActivity activity, String link, long request, Runnable refresh) {
        if (!QuarterlyReminder.selection.current(request)) return;
        Toast.makeText(activity, "접수 일정을 확인하고 있습니다.", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            JSONObject result;
            try { result = PolicyWatchJob.fetch(link); }
            catch (Exception error) { result = null; }
            JSONObject data = result;
            activity.runOnUiThread(() -> {
                if (activity.isDestroyed() || activity.isFinishing() || QuarterlyReminder.enabled(activity)
                    || !QuarterlyReminder.selection.current(request)) return;
                String message = data == null ? "일정을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요."
                    : QuarterlyReminder.accept(activity, link, "", data) ? "분기 알림을 켰습니다."
                    : "예정된 접수 기간과 알림 권한을 확인해 주세요.";
                Toast.makeText(activity, message, Toast.LENGTH_LONG).show();
                refresh.run();
            });
        }).start();
    }

    static boolean closed(String address, JSONObject facts) {
        long now = System.currentTimeMillis();
        String date = facts.optString("deadline", "");
        return ReminderWindow.closed(address, date, facts.optBoolean("closed"), ApplicationStage.today(now))
            || ReminderWindow.timedOut(date, facts.optLong("closesAt", 0), now);
    }

    static String sortKey(SharedPreferences details, String address, JSONObject facts) {
        if (ApplicationStage.applied(selected(details, address)) || closed(address, facts)) return "2";
        String deadline = facts.optString("deadline", "");
        return !facts.optBoolean("unavailable") && ApplicationStage.calendarDay(deadline) >= 0
            ? "0" + deadline : "1";
    }

    static void calendar(Context context, SavedPolicyShelf.Entry item, String date) {
        long start = ApplicationStage.calendarDay(date);
        // 저장함을 열어 둔 사이에 마감되거나 일정이 바뀔 수 있습니다.
        String raw = context.getSharedPreferences("policy_shelf_details", Context.MODE_PRIVATE)
            .getString(item.address(), null);
        if (start < 0 || raw == null) return;
        try {
            JSONObject facts = new JSONObject(raw);
            if (!date.equals(facts.optString("deadline")) || closed(item.address(), facts)) return;
        } catch (org.json.JSONException ignored) { return; }
        Intent add = new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, "신청 마감 · " + item.title())
            .putExtra(CalendarContract.Events.DESCRIPTION, item.address())
            .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, true)
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, ApplicationStage.calendarDraftEnd(start));
        try { context.startActivity(add); }
        catch (android.content.ActivityNotFoundException error) {
            Toast.makeText(context, "일정을 추가할 달력 앱을 찾지 못했습니다.", Toast.LENGTH_LONG).show();
        }
    }
}
