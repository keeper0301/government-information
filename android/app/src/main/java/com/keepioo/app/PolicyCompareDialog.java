package com.keepioo.app;

import android.net.Uri;
import android.widget.Toast;
import androidx.appcompat.app.AlertDialog;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

final class PolicyCompareDialog {
    private PolicyCompareDialog() {}

    static void show(MainActivity activity, String type, List<SavedPolicyShelf.Entry> entries, Consumer<String> open) {
        boolean[] selected = new boolean[entries.size()];
        String[] titles = entries.stream().map(SavedPolicyShelf.Entry::title).toArray(String[]::new);
        AlertDialog dialog = new AlertDialog.Builder(activity).setTitle("비교할 정책 2~3개 선택")
            .setMultiChoiceItems(titles, selected, (window, index, value) -> selected[index] = value)
            .setNegativeButton("취소", null).setPositiveButton("비교", null).create();
        dialog.setOnShowListener(window -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(button -> {
            List<String> ids = new ArrayList<>();
            for (int i = 0; i < selected.length; i++) {
                if (selected[i]) ids.add(Uri.parse(entries.get(i).address()).getLastPathSegment());
            }
            if (ids.size() < 2 || ids.size() > 3) {
                Toast.makeText(activity, "정책을 2개 또는 3개 선택해 주세요.", Toast.LENGTH_SHORT).show();
                return;
            }
            dialog.dismiss();
            open.accept(PolicyLinks.SITE + "/compare?type=" + type + "&ids=" + android.text.TextUtils.join(",", ids));
        }));
        dialog.show();
    }

}
