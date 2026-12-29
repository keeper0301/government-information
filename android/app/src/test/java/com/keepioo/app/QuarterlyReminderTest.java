package com.keepioo.app;

import org.junit.Test;
import static org.junit.Assert.*;
import java.io.File;
import javax.xml.parsers.DocumentBuilderFactory;

// 실제 앱에 등록한 수신기와 예약 복구 경로를 확인합니다.
public class QuarterlyReminderTest {
    @Test public void snapshotBeforeFetchPreservesBothSelections() {
        var watches = new java.util.HashMap<String, String>();
        String link = QuarterlySchedule.MAIN;
        watches.put(link, "이전 예약");
        var pending = QuarterlySchedule.targets(watches, link);
        watches.put(link, "새 예약");
        assertEquals(1, pending.size());
        assertEquals("이전 예약", pending.get(link));
        assertNull(QuarterlySchedule.targets(java.util.Collections.emptyMap(), link).get(link));
        assertTrue(QuarterlySchedule.targets(java.util.Collections.emptyMap(), link).containsKey(link));
        assertTrue(QuarterlySchedule.targets(java.util.Collections.emptyMap(), "").isEmpty());
    }

    @Test public void restoresAfterBootAndUpdate() throws Exception {
        File file = new File("src/main/AndroidManifest.xml");
        if (!file.exists()) file = new File("android/app/src/main/AndroidManifest.xml");
        var doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file);
        var list = doc.getElementsByTagName("receiver");
        for (int i = 0; i < list.getLength(); i++) {
            var receiver = (org.w3c.dom.Element) list.item(i);
            if (!receiver.getAttribute("android:name").equals(".QuarterlyReminder")) continue;
            assertEquals("false", receiver.getAttribute("android:exported"));
            var actions = receiver.getElementsByTagName("action");
            var names = new java.util.HashSet<String>();
            for (int j = 0; j < actions.getLength(); j++)
                names.add(((org.w3c.dom.Element) actions.item(j)).getAttribute("android:name"));
            assertTrue(names.contains("android.intent.action.BOOT_COMPLETED"));
            assertTrue(names.contains("android.intent.action.MY_PACKAGE_REPLACED"));
            return;
        }
        fail("분기별 예약을 복원할 수신기가 없습니다.");
    }
}
