/* MIT License · Copyright (c) 2026 Elena Me, SiaGlobe, SIA GLOBE Ecosystem · Source: https://siaplc.ru · MANIFEST-CODE-MIT */
package com.siaglobe.siadesk;

import android.app.Activity;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.util.Locale;

/**
 * SiaDesk Android — плиточная адресная книга и тонкая оболочка для /m.
 *
 * Плитки хранятся на локальной странице file:///android_asset/www/index.html.
 * Логин, пароль и ключ устройства вводятся только на удалённой странице /m.
 * JS-мостик существует лишь на локальной странице и умеет одно: проверить
 * адрес, порт и режим доступа (view/full) и открыть /m выбранного ПК.
 * Перед загрузкой /m мостик снимается, файловый и content-доступ в WebView
 * выключены. Высота системной клавиатуры учитывается как нижний отступ.
 */
public class MainActivity extends Activity {
    private static final String TILE_PAGE = "file:///android_asset/www/index.html";
    private static final String BRIDGE = "SiaApp";
    private static final String RETURN_BRIDGE = "SiaDeskReturn";

    private WebView webView;
    private FrameLayout root;
    private View customView;
    private WebChromeClient.CustomViewCallback customCallback;
    private int lastImeBottom;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // В старой версии здесь лежал ключ-слово встроенного обновления.
        // Новый клиент обновляется через SiaPublish/Store, ключ больше не нужен.
        getSharedPreferences("siadesk", MODE_PRIVATE).edit().clear().apply();

        root = new FrameLayout(this);
        // Полноэкранный режим не даёт adjustResize сам по себе. Поэтому
        // резервируем под системную клавиатуру её фактическую высоту:
        // WebView становится ниже, и поле ввода / удалённый экран видны над ней.
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                int ime;
                if (Build.VERSION.SDK_INT >= 30) {
                    ime = insets.getInsets(WindowInsets.Type.ime()).bottom;
                } else {
                    int bottom = insets.getSystemWindowInsetBottom();
                    int nav = insets.getStableInsetBottom();
                    ime = bottom > nav ? bottom - nav : 0;
                }
                if (ime != lastImeBottom) {
                    lastImeBottom = ime;
                    root.setPadding(0, 0, 0, ime);
                    if (ime == 0) hideSystemUi();
                }
                return insets;
            }
        });
        webView = new WebView(this);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        // Локальные assets (страница плиток) доступны по file:///android_asset
        // и при setAllowFileAccess(false). Доступ к файлам устройства закрыт.
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.setBackgroundColor(0xFFF5F6FB);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                // На /m штатная кнопка «Сменить сервер» привязана к старому
                // SiaApp.update. В безопасной оболочке этого моста нет,
                // поэтому подключаем только возврат к плиткам.
                view.evaluateJavascript(
                    "(function(){var x=document.getElementById('srvchg');"
                    + "var b=window.SiaDeskReturn;"
                    + "if(!x||!b||typeof b.settings!=='function')return;"
                    + "x.hidden=false;x.onclick=function(){b.settings();};"
                    + "x.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();b.settings();}};"
                    + "})()", null);
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) { callback.onCustomViewHidden(); return; }
                customView = view;
                customCallback = callback;
                view.setBackgroundColor(0xFF000000);
                root.addView(view, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                webView.setVisibility(View.GONE);
                hideSystemUi();
            }

            @Override
            public void onHideCustomView() {
                exitFullscreen();
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        root.requestApplyInsets();

        showTiles();
        hideSystemUi();
    }

    /**
     * Единственный мост к локальной странице плиток. Ни логин, ни пароль,
     * ни настройки он не читает. Возвращает пустую строку при успехе либо
     * текст ошибки для показа на плиточном экране.
     */
    private final class TilesBridge {
        @JavascriptInterface
        public String openServer(String hostText, String portText, String accessText) {
            final String base = normalizeServer(hostText, portText);
            if (base == null) return "Укажите адрес компьютера и порт (1–65535).";
            final boolean viewOnly = "view".equalsIgnoreCase(accessText == null ? "" : accessText.trim());
            runOnUiThread(new Runnable() {
                public void run() { loadServer(base, viewOnly); }
            });
            return "";
        }
    }

    /** На удалённой /m доступно только действие «Сменить сервер». */
    private final class ReturnBridge {
        @JavascriptInterface
        public void settings() {
            runOnUiThread(new Runnable() {
                public void run() { showTiles(); }
            });
        }
    }

    private void showTiles() {
        webView.removeJavascriptInterface(BRIDGE);
        webView.removeJavascriptInterface(RETURN_BRIDGE);
        webView.addJavascriptInterface(new TilesBridge(), BRIDGE);
        webView.loadUrl(TILE_PAGE);
    }

    private void loadServer(String base, boolean viewOnly) {
        // На удалённой странице остаётся только возврат к плиткам.
        webView.removeJavascriptInterface(BRIDGE);
        webView.removeJavascriptInterface(RETURN_BRIDGE);
        webView.addJavascriptInterface(new ReturnBridge(), RETURN_BRIDGE);
        webView.loadUrl(base + "/m" + (viewOnly ? "?access=view" : ""));
    }

    private boolean isTilePage(String url) {
        return url != null && (url.equals(TILE_PAGE) || url.startsWith("file:///android_asset/www/"));
    }

    /**
     * Принимает "host", "host:port", "http://host:port", "https://host".
     * Возвращает базовый адрес без пути или null, если адрес некорректен.
     */
    private String normalizeServer(String hostInput, String portInput) {
        String raw = hostInput == null ? "" : hostInput.trim();
        String port = portInput == null ? "" : portInput.trim();
        if (raw.isEmpty()) return null;

        String scheme = "http";
        String lower = raw.toLowerCase(Locale.ROOT);
        if (lower.startsWith("https://")) { scheme = "https"; raw = raw.substring(8); }
        else if (lower.startsWith("http://")) { raw = raw.substring(7); }

        int slash = raw.indexOf('/');
        if (slash >= 0) raw = raw.substring(0, slash);
        if (raw.isEmpty()) return null;

        // Если отдельного поля порта нет, допускаем host:port в одном поле.
        if (port.isEmpty()) {
            int colon = raw.lastIndexOf(':');
            if (colon > 0 && raw.indexOf(':') == colon
                && raw.substring(colon + 1).matches("\\d+")) {
                port = raw.substring(colon + 1);
                raw = raw.substring(0, colon);
            }
        }
        if (port.isEmpty()) port = scheme.equals("https") ? "443" : "48803";
        if (!port.matches("\\d+")) return null;
        int p;
        try { p = Integer.parseInt(port); } catch (Exception e) { return null; }
        if (p < 1 || p > 65535 || raw.isEmpty()) return null;

        // Только имя/IP-адрес: без логина в URL, пробелов и посторонних знаков.
        if (!raw.matches("[A-Za-z0-9._\\-\\[\\]:]+")) return null;

        String base = scheme + "://" + raw + ":" + p;
        Uri uri = Uri.parse(base);
        if (uri.getHost() == null || uri.getHost().isEmpty()) return null;
        return base;
    }

    private void exitFullscreen() {
        if (customView == null) return;
        root.removeView(customView);
        customView = null;
        webView.setVisibility(View.VISIBLE);
        if (customCallback != null) { customCallback.onCustomViewHidden(); customCallback = null; }
        hideSystemUi();
    }

    private void hideSystemUi() {
        View d = getWindow().getDecorView();
        d.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onBackPressed() {
        if (customView != null) { exitFullscreen(); return; }
        String url = webView == null ? "" : webView.getUrl();
        if (!isTilePage(url)) {
            // Назад с рабочей /m — к плиткам (мостик снова появится только на локальной).
            showTiles();
            return;
        }
        // На локальной странице системная кнопка «Назад» сначала закрывает
        // форму подключения, если она открыта; иначе выходит из приложения.
        webView.evaluateJavascript("Boolean(window.siaBack && window.siaBack())", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if (!"true".equals(value)) finish();
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface(BRIDGE);
            webView.removeJavascriptInterface(RETURN_BRIDGE);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
