package com.linux.se;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.graphics.Color;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.net.URLEncoder;

/**
 * Browser WebView gaya Chrome: tombol home/back/forward/reload, kolom URL, progres, menu.
 * Dibuka dari perintah shell:  web <url>
 * Atau dari Java:            WebViewActivity.open(context, "https://...");
 */
public class WebViewActivity extends Activity {

    public static final String EXTRA_URL = "url";
    private static final String HOME_URL = "https://www.google.com/";
    private static final int COLOR_BAR = 0xFF202124;
    private static final int COLOR_FIELD = 0xFF303134;
    private static final int COLOR_TEXT = 0xFFE8EAED;
    private static final int COLOR_DIM = 0xFF9AA0A6;

    private LinearLayout root;
    private LinearLayout toolbar;
    private ProgressBar progress;
    private FrameLayout frame;
    private WebView web;
    private EditText urlField;
    private ImageButton btnBack;
    private ImageButton btnForward;
    private View customView;
    private WebChromeClient.CustomViewCallback customCallback;

    public static void open(Context ctx, String url) {
        Intent i = new Intent(ctx, WebViewActivity.class);
        i.putExtra(EXTRA_URL, url);
        if (!(ctx instanceof Activity)) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void toast(String msg) {
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
    }

    /** Tombol navigasi berupa gambar (tanpa simbol teks). */
    private ImageButton navButton(int iconRes, View.OnClickListener listener) {
        ImageButton b = new ImageButton(this);
        b.setImageResource(iconRes);
        b.setBackgroundColor(Color.TRANSPARENT);
        b.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        b.setPadding(dp(8), dp(8), dp(8), dp(8));
        b.setOnClickListener(listener);
        b.setLayoutParams(new LinearLayout.LayoutParams(dp(42), dp(40)));
        return b;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(COLOR_BAR);

        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(COLOR_BAR);

        // ----- toolbar -----
        toolbar = new LinearLayout(this);
        toolbar.setOrientation(LinearLayout.HORIZONTAL);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setPadding(dp(4), dp(6), dp(6), dp(6));
        toolbar.setBackgroundColor(COLOR_BAR);

        ImageButton btnHome = navButton(R.drawable.nav_home, v -> web.loadUrl(HOME_URL));
        btnBack = navButton(R.drawable.nav_back, v -> { if (web.canGoBack()) web.goBack(); });
        btnForward = navButton(R.drawable.nav_forward, v -> { if (web.canGoForward()) web.goForward(); });
        ImageButton btnReload = navButton(R.drawable.nav_reload, v -> web.reload());
        ImageButton btnMenu = navButton(R.drawable.nav_menu, this::showMenu);

        urlField = new EditText(this);
        urlField.setSingleLine(true);
        urlField.setTextColor(COLOR_TEXT);
        urlField.setHintTextColor(COLOR_DIM);
        urlField.setTextSize(15);
        urlField.setHint("Cari atau ketik URL");
        urlField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        urlField.setImeOptions(EditorInfo.IME_ACTION_GO);
        urlField.setPadding(dp(14), 0, dp(14), 0);
        GradientDrawable fieldBg = new GradientDrawable();
        fieldBg.setColor(COLOR_FIELD);
        fieldBg.setCornerRadius(dp(20));
        urlField.setBackground(fieldBg);
        urlField.setOnEditorActionListener((tv, actionId, event) -> {
            boolean enter = event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER
                    && event.getAction() == KeyEvent.ACTION_DOWN;
            if (actionId == EditorInfo.IME_ACTION_GO || enter) {
                go(urlField.getText().toString());
                hideKeyboard();
                return true;
            }
            return false;
        });
        LinearLayout.LayoutParams fieldLp = new LinearLayout.LayoutParams(0, dp(40), 1f);
        fieldLp.setMargins(dp(4), 0, dp(4), 0);
        urlField.setLayoutParams(fieldLp);

        toolbar.addView(btnHome);
        toolbar.addView(btnBack);
        toolbar.addView(btnForward);
        toolbar.addView(btnReload);
        toolbar.addView(urlField);
        toolbar.addView(btnMenu);
        root.addView(toolbar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // ----- progres pemuatan -----
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setVisibility(View.GONE);
        root.addView(progress, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        // ----- area WebView -----
        frame = new FrameLayout(this);
        web = new WebView(this);
        frame.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(frame, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        setupWebView();

        String initial = getIntent().getStringExtra(EXTRA_URL);
        go(initial == null || initial.trim().isEmpty() ? HOME_URL : initial);
    }

    private void setupWebView() {
        WebSettings st = web.getSettings();
        st.setJavaScriptEnabled(true);
        st.setDomStorageEnabled(true);
        st.setMediaPlaybackRequiresUserGesture(false);
        st.setLoadWithOverviewMode(true);
        st.setUseWideViewPort(true);
        st.setSupportZoom(true);
        st.setBuiltInZoomControls(true);
        st.setDisplayZoomControls(false);
        st.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        // Hapus penanda WebView dari User-Agent supaya situs memperlakukannya seperti Chrome mobile.
        String ua = st.getUserAgentString();
        if (ua != null) st.setUserAgentString(ua.replace("; wv", "").replace("Version/4.0 ", ""));

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(web, true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String scheme = u.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Exception e) {
                    toast("Tidak ada aplikasi untuk membuka link ini");
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String u, Bitmap icon) {
                progress.setVisibility(View.VISIBLE);
                if (!urlField.hasFocus()) urlField.setText(u);
                refreshNav();
            }

            @Override
            public void onPageFinished(WebView view, String u) {
                progress.setVisibility(View.GONE);
                if (!urlField.hasFocus()) urlField.setText(u);
                refreshNav();
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String u, boolean isReload) {
                refreshNav();
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                progress.setProgress(p);
            }

            // dukungan video layar penuh
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) { callback.onCustomViewHidden(); return; }
                customView = view;
                customCallback = callback;
                toolbar.setVisibility(View.GONE);
                progress.setVisibility(View.GONE);
                web.setVisibility(View.GONE);
                frame.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            }

            @Override
            public void onHideCustomView() {
                if (customView == null) return;
                frame.removeView(customView);
                customView = null;
                toolbar.setVisibility(View.VISIBLE);
                web.setVisibility(View.VISIBLE);
                if (customCallback != null) customCallback.onCustomViewHidden();
                customCallback = null;
            }
        });
    }

    /** Alamat lengkap dipakai apa adanya; teks biasa dicari di Google. */
    private void go(String raw) {
        String s = raw == null ? "" : raw.trim();
        if (s.isEmpty()) return;
        if (s.matches("(?i)^(https?|file)://.*")) { web.loadUrl(s); return; }
        if (!s.contains(" ") && s.contains(".")) { web.loadUrl("https://" + s); return; }
        try {
            web.loadUrl("https://www.google.com/search?q=" + URLEncoder.encode(s, "UTF-8"));
        } catch (Exception e) {
            toast("Pencarian gagal");
        }
    }

    private void refreshNav() {
        if (web == null) return;
        btnBack.setAlpha(web.canGoBack() ? 1f : 0.35f);
        btnForward.setAlpha(web.canGoForward() ? 1f : 0.35f);
    }

    private void hideKeyboard() {
        InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (imm != null) imm.hideSoftInputFromWindow(urlField.getWindowToken(), 0);
        urlField.clearFocus();
    }

    private void showMenu(View anchor) {
        PopupMenu pm = new PopupMenu(this, anchor);
        pm.getMenu().add(0, 1, 0, "Muat ulang");
        pm.getMenu().add(0, 2, 1, "Buka di browser luar");
        pm.getMenu().add(0, 3, 2, "Salin link");
        pm.setOnMenuItemClickListener(item -> {
            String current = web.getUrl();
            switch (item.getItemId()) {
                case 1:
                    web.reload();
                    break;
                case 2:
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(current)));
                    } catch (Exception e) {
                        toast("Tidak ada browser lain");
                    }
                    break;
                case 3:
                    ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                    if (cm != null && current != null) {
                        cm.setPrimaryClip(ClipData.newPlainText("url", current));
                        toast("Link disalin");
                    }
                    break;
                default:
                    break;
            }
            return true;
        });
        pm.show();
    }

    @Override
    public void onBackPressed() {
        if (customView != null) {
            web.getWebChromeClient().onHideCustomView();
        } else if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.stopLoading();
            frame.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
