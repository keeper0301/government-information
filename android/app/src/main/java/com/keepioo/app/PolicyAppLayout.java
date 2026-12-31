package com.keepioo.app;

import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import java.util.function.Consumer;

final class PolicyAppLayout {
    final Button save, retry;
    final NewsBanner banner;
    private final View web, shelf;
    private final LinearLayout controls;
    private final Button homeTab, policyTab, newsTab, shelfTab;

    PolicyAppLayout(MainActivity activity, View shelf, Consumer<String> open, Runnable openShelf,
        Runnable togglePolicy, Runnable retryLoad) {
        this.shelf = shelf;
        ViewGroup content = activity.findViewById(android.R.id.content);
        web = content.getChildAt(0);
        // 가상 기기에서 화면 전환 후 본문이 비는 현상을 피합니다. 정식 앱과 실기기는 기존 방식을 유지합니다.
        boolean debug = (activity.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (debug && "ranchu".equals(android.os.Build.HARDWARE) && "sdk_gphone64_x86_64".equals(android.os.Build.MODEL)) {
            activity.getBridge().getWebView().setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        }
        content.removeView(web);
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);
        content.addView(column, new ViewGroup.LayoutParams(-1, -1));
        FrameLayout screen = new FrameLayout(activity);
        column.addView(screen, new LinearLayout.LayoutParams(-1, 0, 1));
        screen.addView(web, new FrameLayout.LayoutParams(-1, -1));
        screen.addView(shelf, new FrameLayout.LayoutParams(-1, -1));
        ViewCompat.setOnApplyWindowInsetsListener(screen, (view, insets) -> {
            var top = insets.getInsets(WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.displayCutout());
            shelf.setPadding(top.left, top.top, top.right, 0);
            return insets;
        });
        controls = new LinearLayout(activity);
        controls.setOrientation(LinearLayout.VERTICAL);
        column.addView(controls, new LinearLayout.LayoutParams(-1, -2));

        retry = new Button(activity);
        retry.setText("연결을 확인한 뒤 다시 시도");
        retry.setOnClickListener(view -> retryLoad.run());
        retry.setVisibility(View.GONE);
        controls.addView(retry, new LinearLayout.LayoutParams(-1, -2));
        save = new Button(activity);
        save.setMinHeight(dp(save, 48));
        save.setTextSize(16);
        save.setTextColor(0xff153e75);
        save.setTypeface(null, Typeface.BOLD);
        save.setBackground(surface(0xffedf5ff));
        save.setVisibility(View.GONE);
        save.setOnClickListener(view -> togglePolicy.run());
        controls.addView(save, new LinearLayout.LayoutParams(-1, -2));

        LinearLayout adSpace = new LinearLayout(activity);
        adSpace.setGravity(Gravity.CENTER);
        adSpace.setVisibility(View.GONE);
        // 배너와 뉴스 링크, 메뉴 사이에 누를 수 없는 여백을 둡니다.
        int gap = Math.round(16 * activity.getResources().getDisplayMetrics().density);
        LinearLayout.LayoutParams adLayout = new LinearLayout.LayoutParams(-1, -2);
        adLayout.topMargin = gap;
        adLayout.bottomMargin = gap;
        controls.addView(adSpace, adLayout);
        Button privacy = new Button(activity);
        privacy.setText("광고 개인정보 설정");
        privacy.setVisibility(View.GONE);
        controls.addView(privacy, new LinearLayout.LayoutParams(-1, -2));
        banner = new NewsBanner(activity, adSpace, privacy);

        LinearLayout navigation = new LinearLayout(activity);
        navigation.setBackgroundColor(0xffffffff);
        navigation.setBaselineAligned(false);
        column.addView(navigation, new LinearLayout.LayoutParams(-1, -2));
        // 시스템 메뉴와 키보드가 앱 버튼을 가리지 않게 합니다.
        ViewCompat.setOnApplyWindowInsetsListener(column, (view, insets) -> {
            var bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            navigation.setPadding(bars.left, 0, bars.right, bars.bottom);
            navigation.setVisibility(insets.isVisible(WindowInsetsCompat.Type.ime()) ? View.GONE : View.VISIBLE);
            return insets;
        });
        ViewCompat.requestApplyInsets(column);
        homeTab = tab(navigation, "홈", () -> open.accept(PolicyLinks.SITE));
        policyTab = tab(navigation, "정책 찾기", () -> open.accept(PolicyLinks.SITE + "/welfare"));
        newsTab = tab(navigation, "정책뉴스", () -> open.accept(PolicyLinks.SITE + "/news"));
        shelfTab = tab(navigation, "저장", openShelf);
        showShelf(false);
        select(null);
    }

    void showShelf(boolean show) {
        shelf.setVisibility(show ? View.VISIBLE : View.GONE);
        web.setVisibility(show ? View.GONE : View.VISIBLE);
        controls.setVisibility(show ? View.GONE : View.VISIBLE);
    }

    void select(String address) {
        boolean showingShelf = shelf.getVisibility() == View.VISIBLE;
        String path = address == null ? "/" : Uri.parse(address).getPath();
        selected(homeTab, !showingShelf && "/".equals(path));
        selected(policyTab, !showingShelf && path != null && path.matches("/(welfare|loan|policy|search|compare)(/.*)?"));
        selected(newsTab, !showingShelf && path != null && path.matches("/news(/.*)?"));
        selected(shelfTab, showingShelf);
    }

    private static int dp(View view, int size) {
        return Math.round(size * view.getResources().getDisplayMetrics().density);
    }

    private static RippleDrawable surface(int color) {
        return new RippleDrawable(ColorStateList.valueOf(0x30174ea6), new ColorDrawable(color), null);
    }

    private static Button tab(LinearLayout row, String label, Runnable action) {
        Button tab = new Button(row.getContext(), null, android.R.attr.borderlessButtonStyle);
        tab.setText(label);
        tab.setMinHeight(dp(tab, 56));
        tab.setTextSize(15);
        tab.setSingleLine(false);
        tab.setGravity(Gravity.CENTER);
        tab.setPadding(0, dp(tab, 5), 0, dp(tab, 8));
        tab.setCompoundDrawablePadding(dp(tab, 4));
        tab.setMinWidth(0);
        tab.setMinimumWidth(0);
        tab.setOnClickListener(view -> action.run());
        row.addView(tab, new LinearLayout.LayoutParams(0, -1, 1));
        return tab;
    }

    private static void selected(Button tab, boolean selected) {
        if (tab.getBackground() instanceof RippleDrawable && tab.getCompoundDrawables()[1] != null
            && tab.isSelected() == selected) return;
        tab.setSelected(selected);
        // 선택하지 않은 탭에도 같은 높이의 투명 표시를 두어 글자 위치를 유지합니다.
        GradientDrawable indicator = new GradientDrawable();
        indicator.setSize(dp(tab, 28), dp(tab, 4));
        indicator.setCornerRadius(dp(tab, 2));
        indicator.setColor(selected ? 0xff174ea6 : 0x00000000);
        tab.setCompoundDrawablesWithIntrinsicBounds(null, indicator, null, null);
        tab.setBackground(surface(selected ? 0xffe8f2ff : 0xffffffff));
        tab.setTypeface(null, selected ? Typeface.BOLD : Typeface.NORMAL);
        tab.setTextColor(selected ? 0xff174ea6 : 0xff1e293b);
    }
}
