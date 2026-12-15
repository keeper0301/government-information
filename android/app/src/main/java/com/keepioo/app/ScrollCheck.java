package com.keepioo.app;

// 화면 위치를 확인하는 동안 생긴 스크롤은 한 번의 추가 확인으로 합칩니다.
final class ScrollCheck {
    private boolean busy;
    private boolean moved;

    boolean begin() {
        if (busy) {
            moved = true;
            return false;
        }
        busy = true;
        moved = false;
        return true;
    }

    boolean finish() {
        busy = false;
        return moved;
    }
}
