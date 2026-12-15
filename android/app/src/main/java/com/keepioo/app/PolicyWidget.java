package com.keepioo.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;
import org.json.JSONObject;

public final class PolicyWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        render(context, manager, ids);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, PolicyWidget.class));
        if (ids.length > 0) render(context, manager, ids);
    }

    private static void render(Context context, AppWidgetManager manager, int[] ids) {
        var saved = context.getSharedPreferences("saved_policies", Context.MODE_PRIVATE);
        var details = context.getSharedPreferences("policy_shelf_details", Context.MODE_PRIVATE);
        String address = null;
        String title = "마감일이 있는 정책을 저장해 보세요";
        String nearest = null;
        // 저장함과 같은 기준으로 신청 완료, 마감, 확인 불가 항목을 제외합니다.
        for (var entry : saved.getAll().entrySet()) {
            String link = entry.getKey();
            if (PolicyLinks.detail(link) == null || !(entry.getValue() instanceof String name)) continue;
            try {
                JSONObject facts = new JSONObject(details.getString(link, "{}"));
                String key = PolicyApplicationStatus.sortKey(details, link, facts);
                if (!key.startsWith("0") || nearest != null && key.compareTo(nearest) >= 0) continue;
                nearest = key;
                address = link;
                title = name;
            } catch (org.json.JSONException ignored) { /* 손상된 항목만 건너뜁니다. */ }
        }
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.policy_widget);
        views.setTextViewText(R.id.policy_title, title);
        views.setTextViewText(R.id.policy_date, nearest == null ? "키피오 · 마감 일정" : "키피오 · " + nearest.substring(1) + " 마감");
        Intent open = new Intent(context, MainActivity.class);
        if (address != null) open.setAction(Intent.ACTION_VIEW).setData(Uri.parse(address));
        views.setOnClickPendingIntent(R.id.policy_panel, PendingIntent.getActivity(context, 121512, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(ids, views);
    }
}
