package com.ng.venobot.app;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int VENO_BRAND_GREEN = Color.parseColor("#165B33");

    private final class AndroidSecurityBridge {
        @JavascriptInterface
        public void setSecureScreen(final boolean enabled) {
            runOnUiThread(() -> {
                Window window = getWindow();
                if (window == null) {
                    return;
                }
                if (enabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                }
            });
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureSystemBarsAndInsets();
        registerSecurityBridge();
    }

    private void registerSecurityBridge() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        WebView webView = getBridge().getWebView();
        webView.addJavascriptInterface(new AndroidSecurityBridge(), "VenoAndroidSecurity");
    }

    @Override
    public void onResume() {
        super.onResume();
        applySystemBarAppearance();
    }

    @SuppressWarnings("deprecation")
    private void applySystemBarAppearance() {
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }
    }

    private int getFallbackStatusBarHeight() {
        int resId = getResources().getIdentifier("status_bar_height", "dimen", "android");
        return resId > 0 ? getResources().getDimensionPixelSize(resId) : 0;
    }

    private void applyWebViewMargins(View webView, int left, int top, int right, int bottom) {
        ViewGroup.LayoutParams rawParams = webView.getLayoutParams();
        if (rawParams instanceof ViewGroup.MarginLayoutParams) {
            ViewGroup.MarginLayoutParams mlp = (ViewGroup.MarginLayoutParams) rawParams;
            if (mlp.leftMargin != left || mlp.topMargin != top || mlp.rightMargin != right || mlp.bottomMargin != bottom) {
                mlp.leftMargin = left;
                mlp.topMargin = top;
                mlp.rightMargin = right;
                mlp.bottomMargin = bottom;
                webView.setLayoutParams(mlp);
            }
        }
    }

    private void configureSystemBarsAndInsets() {
        applySystemBarAppearance();

        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }

        final View webView = getBridge().getWebView();
        final View rootView = (View) webView.getParent();
        final View contentView = findViewById(android.R.id.content);

        getWindow().getDecorView().setBackgroundColor(VENO_BRAND_GREEN);
        if (contentView != null) {
            contentView.setBackgroundColor(VENO_BRAND_GREEN);
        }
        if (rootView != null) {
            rootView.setBackgroundColor(VENO_BRAND_GREEN);
        }

        // Apply immediate fallback top margin before first WindowInsets pass
        int fallbackTop = getFallbackStatusBarHeight();
        if (fallbackTop > 0) {
            applyWebViewMargins(webView, 0, fallbackTop, 0, 0);
        }

        View targetForInsets = contentView != null ? contentView : (rootView != null ? rootView : webView);
        ViewCompat.setOnApplyWindowInsetsListener(targetForInsets, (v, windowInsets) -> {
            Insets systemBars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());

            int topInset = systemBars.top > 0 ? systemBars.top : getFallbackStatusBarHeight();
            int bottomInset = Math.max(systemBars.bottom, ime.bottom);

            applyWebViewMargins(webView, systemBars.left, topInset, systemBars.right, bottomInset);
            return WindowInsetsCompat.CONSUMED;
        });

        ViewCompat.requestApplyInsets(targetForInsets);
    }
}
