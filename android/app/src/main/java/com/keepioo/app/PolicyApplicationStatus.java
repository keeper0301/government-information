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
                dialog.dismiss();
                refresh.run();
            })
            .setNegativeButton("취소", null)
            .show();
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
