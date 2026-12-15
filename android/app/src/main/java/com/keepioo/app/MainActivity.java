package com.keepioo.app;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import org.json.JSONObject;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.util.LinkedHashMap;
import java.util.Objects;
public class MainActivity extends BridgeActivity {
    private static final String SITE = PolicyLinks.SITE;
    private SavedPolicyShelf shelf;
    private PolicyAppLayout layout;
    private String failedAddress;
    private final LinkedHashMap<String, Integer> scrollPositions = new LinkedHashMap<>(24, 0.75f, true);
    private String restoreAddress;
    private String visibleAddress;
    private int restorePosition;
    private WebView website;
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (getBridge() == null) return;
        website = getBridge().getWebView();
        shelf = new SavedPolicyShelf(this, this::open);
        layout = new PolicyAppLayout(this, shelf.view(), this::open, this::showShelf, this::togglePolicy,
            () -> { if (failedAddress != null) open(failedAddress); });
        website.setOnScrollChangeListener((view, x, y, oldX, oldY) -> {
            if (visibleAddress != null && PolicyLinks.detail(visibleAddress) == null) {
                scrollPositions.put(visibleAddress, y);
                if (scrollPositions.size() > 20) scrollPositions.remove(scrollPositions.keySet().iterator().next());
            }
            layout.banner.checkContentPosition(website);
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (shelf.view().getVisibility() == View.VISIBLE) showWeb(true);
                else if (website.canGoBack()) {
                    var history = website.copyBackForwardList();
                    var previous = history.getItemAtIndex(history.getCurrentIndex() - 1);
                    restoreAddress = previous == null ? null : previous.getUrl();
                    restorePosition = scrollPositions.getOrDefault(restoreAddress, 0);
                    if (!layout.banner.showAfterReading(restoreAddress, website::goBack)) website.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });
        SubscriptionNavigation.install(website);
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // 화면의 목록 버튼도 실제 사용자 동작과 직전 목록을 확인합니다.
                if (request.isForMainFrame() && request.hasGesture() && !request.isRedirect()) {
                    var history = view.copyBackForwardList();
                    int index = history.getCurrentIndex();
                    var previous = index > 0 ? history.getItemAtIndex(index - 1) : null;
                    String target = request.getUrl().toString();
                    if (previous != null && ReadingGate.listTap(view.getUrl(), target, previous.getUrl(), true)
                        && layout.banner.showAfterReading(previous.getUrl(), () -> view.loadUrl(target))) return true;
                }
                return SubscriptionNavigation.isBlocked(request.getUrl())
                    || super.shouldOverrideUrlLoading(view, request);
            }
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (SubscriptionNavigation.isBlocked(request.getUrl())) {
                    return SubscriptionNavigation.blockedResponse();
                }
                return super.shouldInterceptRequest(view, request);
            }
            @Override
            public void onPageCommitVisible(WebView view, String url) {
                super.onPageCommitVisible(view, url);
                SubscriptionNavigation.hidePurchaseLinks(view, url);
                layout.banner.checkContentPosition(view);
                readPolicyDetails(view, url);
                restoreScroll(view, url);
            }
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (failedAddress == null) readPolicyDetails(view, url);
                restoreScroll(view, url);
            }
            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
                super.doUpdateVisitedHistory(view, url, reload);
                if (SubscriptionNavigation.isBlocked(Uri.parse(url))) {
                    view.post(() -> view.loadUrl(SITE));
                    return;
                }
                visibleAddress = url;
                layout.select(visibleAddress);
                updateSaveButton(url);
                layout.banner.update(shelf.view().getVisibility() == View.VISIBLE ? null : url);
                view.postDelayed(() -> {
                    readPolicyDetails(view, url);
                    restoreScroll(view, url);
                }, 180);
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                super.onPageStarted(view, url, icon);
                failedAddress = null;
                layout.retry.setVisibility(View.GONE);
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request.isForMainFrame()) {
                    failedAddress = request.getUrl().toString();
                    layout.retry.setVisibility(View.VISIBLE);
                }
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                super.onReceivedHttpError(view, request, response);
                if (request.isForMainFrame() && (response.getStatusCode() == 404 || response.getStatusCode() == 410))
                    shelf.markUnavailable(PolicyLinks.detail(request.getUrl().toString()));
            }
        });
        openIncoming(getIntent());
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openIncoming(intent);
    }

    private void openIncoming(Intent intent) {
        if (website == null || intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        String address = PolicyLinks.incoming(intent.getDataString());
        if (address != null) open(address);
    }

    private void open(String address) {
        boolean navigate = !address.equals(website.getUrl()) || failedAddress != null;
        showWeb(!navigate);
        if (navigate) website.loadUrl(address);
    }
    private void showWeb(boolean restore) {
        layout.showShelf(false);
        // 새 화면을 열 때는 이전 화면의 광고를 다시 요청하지 않습니다.
        layout.banner.update(restore ? website.getUrl() : null);
        layout.select(visibleAddress);
    }
    private void showShelf() {
        shelf.refresh();
        layout.showShelf(true);
        layout.banner.update(null);
        layout.select(visibleAddress);
    }

    @Override public void onDestroy() {
        if (layout != null) layout.banner.close();
        super.onDestroy();
    }

    private void updateSaveButton(String address) {
        String policy = PolicyLinks.detail(address);
        layout.save.setVisibility(policy == null ? View.GONE : View.VISIBLE);
        if (policy != null) layout.save.setText(shelf.contains(policy) ? "저장 해제" : "이 정책 저장");
    }

    private void togglePolicy() {
        String address = website.getUrl();
        String policy = PolicyLinks.detail(address);
        if (policy == null) return;
        shelf.toggle(policy, website.getTitle());
        updateSaveButton(address);
        readPolicyDetails(website, address);
    }

    private void readPolicyDetails(WebView view, String address) {
        String policy = PolicyLinks.detail(address);
        if (policy == null || !Objects.equals(address, view.getUrl())) return;
        shelf.remember(policy, view.getTitle());
        if (!shelf.contains(policy)) return;
        view.evaluateJavascript("document.querySelector('[data-keepio-policy-facts]')?.getAttribute('data-keepio-policy-facts') ?? null", value -> {
            if (value == null || !Objects.equals(address, view.getUrl())) return;
            try {
                Object raw = new org.json.JSONTokener(value).nextValue();
                if (!(raw instanceof String)) return;
                JSONObject data = new JSONObject((String) raw);
                if (Uri.parse(policy).getPath().equals(data.optString("path"))) shelf.updateDetails(policy, data);
            } catch (org.json.JSONException ignored) { /* 확인할 수 없는 자료는 저장하지 않습니다. */ }
        });
    }
    private void restoreScroll(WebView view, String address) {
        if (restoreAddress == null || !restoreAddress.equals(address) || !address.equals(view.getUrl())) return;
        if (view.getContentHeight() <= 0) return;
        view.scrollTo(0, restorePosition);
        if (view.getScrollY() >= restorePosition) restoreAddress = null;
    }
}
