package vn.vygo.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final int SELECT_FILES = 1;
    private static final int ALLOW_NOTIFICATIONS = 2;
    private final Uri webOrigin = Uri.parse(BuildConfig.WEB_ORIGIN);
    private WebView webView;
    private ValueCallback<Uri[]> fileSelection;
    private JavaScriptReplyProxy notificationPermissionReply;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        CookieManager.getInstance().setAcceptCookie(true);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView.setWebViewClient(new AppWebViewClient());
        enableSessionPersistence();
        enableNotifications();
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                completeFileSelection(null);
                fileSelection = callback;
                try {
                    startActivityForResult(params.createIntent(), SELECT_FILES);
                } catch (ActivityNotFoundException ignored) {
                    completeFileSelection(null);
                }
                return true;
            }
        });

        FrameLayout content = new FrameLayout(this);
        content.setBackgroundColor(Color.rgb(16, 39, 30));
        content.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            content.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                Insets insets = windowInsets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return windowInsets;
            });
        }
        setContentView(content);
        if (!openNotification(getIntent()) && (savedInstanceState == null || webView.restoreState(savedInstanceState) == null)) {
            webView.loadUrl(BuildConfig.WEB_ORIGIN + "/");
        }
    }

    private void enableSessionPersistence() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(webView, "VYGO_SESSION", Collections.singleton(BuildConfig.WEB_ORIGIN),
                (view, message, sourceOrigin, isMainFrame, reply) -> {
                    if (isMainFrame && "persist".equals(message.getData())) CookieManager.getInstance().flush();
                });
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    private void enableNotifications() {
        if (FirebaseApp.getApps(this).isEmpty() || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        NotificationMessagingService.createChannel(this);
        WebViewCompat.addWebMessageListener(webView, "VYGO_ORDER_PUSH", Collections.singleton(BuildConfig.WEB_ORIGIN),
                (view, message, sourceOrigin, isMainFrame, reply) -> {
                    if (!isMainFrame || !"register".equals(message.getData())) return;
                    if (NotificationMessagingService.canNotify(this)) {
                        replyWithRegistrationToken(reply);
                    } else if (Build.VERSION.SDK_INT >= 33 && notificationPermissionReply == null
                            && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                            && !getPreferences(MODE_PRIVATE).getBoolean("order_notification_permission_requested", false)) {
                        notificationPermissionReply = reply;
                        getPreferences(MODE_PRIVATE).edit().putBoolean("order_notification_permission_requested", true).apply();
                        requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, ALLOW_NOTIFICATIONS);
                    }
                });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != ALLOW_NOTIFICATIONS) return;
        JavaScriptReplyProxy reply = notificationPermissionReply;
        notificationPermissionReply = null;
        if (reply != null && NotificationMessagingService.canNotify(this)) replyWithRegistrationToken(reply);
    }

    private void replyWithRegistrationToken(JavaScriptReplyProxy reply) {
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(this, reply::postMessage);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        openNotification(intent);
    }

    private boolean openNotification(Intent intent) {
        String notice = intent.getStringExtra(NotificationMessagingService.NOTICE_ID);
        String order = intent.getStringExtra(NotificationMessagingService.ORDER_ID);
        intent.removeExtra(NotificationMessagingService.NOTICE_ID);
        intent.removeExtra(NotificationMessagingService.ORDER_ID);
        if (NotificationMessagingService.isId(notice)) {
            webView.loadUrl(BuildConfig.WEB_ORIGIN + "/notifications/" + notice);
            return true;
        }
        if (NotificationMessagingService.isId(order)) {
            webView.loadUrl(BuildConfig.WEB_ORIGIN + "/seller/sales/" + order);
            return true;
        }
        return false;
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == SELECT_FILES) completeFileSelection(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
    }

    private void completeFileSelection(Uri[] files) {
        if (fileSelection == null) return;
        ValueCallback<Uri[]> callback = fileSelection;
        fileSelection = null;
        callback.onReceiveValue(files);
    }

    @Override
    public void onBackPressed() {
        if (webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        completeFileSelection(null);
        if (webView.getParent() instanceof ViewGroup parent) parent.removeView(webView);
        webView.destroy();
        super.onDestroy();
    }

    private boolean isWebOrigin(Uri url) {
        return url.getUserInfo() == null && webOrigin.getScheme().equalsIgnoreCase(url.getScheme())
                && webOrigin.getHost().equalsIgnoreCase(url.getHost()) && effectivePort(webOrigin) == effectivePort(url);
    }

    private static int effectivePort(Uri url) {
        if (url.getPort() != -1) return url.getPort();
        return "https".equalsIgnoreCase(url.getScheme()) ? 443 : 80;
    }

    private WebResourceResponse openAsset(String path) {
        try {
            InputStream stream = getAssets().open(path);
            String extension = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
            String mime = switch (extension) {
                case "js", "mjs" -> "text/javascript";
                case "webmanifest" -> "application/manifest+json";
                case "woff2" -> "font/woff2";
                default -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
            };
            if (mime == null) mime = "application/octet-stream";
            String encoding = mime.startsWith("text/") || mime.endsWith("json") ? "UTF-8" : null;
            return new WebResourceResponse(mime, encoding, 200, "OK",
                    Collections.singletonMap("Cache-Control", "no-store"), stream);
        } catch (IOException ignored) {
            return null;
        }
    }

    private final class AppWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!isWebOrigin(url) || !"GET".equals(request.getMethod())) return null;

            String path = url.getPath();
            if (path == null || path.isEmpty() || path.equals("/")) return openAsset("index.html");
            // The packaged UI and live API share an origin, including their session cookies.
            if (path.equals("/api") || path.startsWith("/api/") || path.equals("/health") || path.startsWith("/health/")) {
                return null;
            }
            WebResourceResponse asset = openAsset(path.substring(1));
            if (asset != null) return asset;
            if (request.isForMainFrame()) return openAsset("index.html");
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (isWebOrigin(url) || !request.isForMainFrame()) return false;
            String scheme = url.getScheme();
            if ("https".equals(scheme) || "http".equals(scheme) || "mailto".equals(scheme) || "tel".equals(scheme)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException ignored) {
                    // The device has no application for this external link.
                }
            }
            return true;
        }
    }
}
