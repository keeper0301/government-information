package com.keepioo.app;

import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;
import org.junit.Test;
import static org.junit.Assert.*;

public class PolicyDigestResetTest {
    @Test public void turningBackOnKeepsDailyLimitWithoutKeepingPreferences() {
        long morning = ApplicationStage.calendarDay("2026-12-15");
        Map<String, Object> data = new HashMap<>(Map.of("enabled", morning - 1, "checked", morning,
            "area", "서울", "topic", "주거", "lastId", "이전 공고", "sent", morning));
        // 휴대폰에 저장하지 않고 실제 설정 해제 코드가 남긴 값만 검사합니다.
        ClassLoader loader = getClass().getClassLoader();
        var editor = Proxy.newProxyInstance(loader, new Class<?>[]{SharedPreferences.Editor.class},
            (self, method, args) -> {
                switch (method.getName()) {
                    case "clear": data.clear(); break;
                    case "putLong": data.put((String) args[0], args[1]); break;
                    case "apply": return null;
                    default: throw new AssertionError(method.getName());
                }
                return self;
            });
        var state = (SharedPreferences) Proxy.newProxyInstance(loader, new Class<?>[]{SharedPreferences.class},
            (self, method, args) -> switch (method.getName()) {
                case "edit" -> editor;
                case "getLong" -> data.getOrDefault(args[0], args[1]);
                default -> throw new AssertionError(method.getName());
            });
        PolicyDigestSettings.clearSelection(state);
        long checked = state.getLong("checked", 0);
        assertFalse(PolicyDigestTime.due(morning + 3600000L, checked));
        assertTrue(PolicyDigestTime.due(morning + 86400000L, checked));
        assertEquals(Map.of("checked", morning), data);
    }
}
