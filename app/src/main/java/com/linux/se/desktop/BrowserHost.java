package com.linux.se.desktop;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.SystemClock;
import android.util.Base64;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

/**
 * Browser di dalam jendela LinuxSHKing. Tiap tab adalah WebView asli yang ditempelkan tepat di atas area
 * isi jendela Browser (lapisan antara desktop dan TrackPad). Antarmuka (tab, alamat, tombol) digambar oleh
 * JavaScript; JavaScript hanya melaporkan posisi/ukuran/keterlihatan area isi, dan meneruskan kursor
 * virtual ke WebView sebagai event mouse. Semua method dipanggil di thread UI.
 */
final class BrowserHost {

    interface Host {
        void js(String code);
        void toast(String msg);
        boolean pickFile(Intent intent);
    }

    private static final int MAX_TABS = 12;
    /* skala dasar halaman (zoom 0): lebih kecil dari 1 px halaman = 1 px desktop agar isi tidak sempit di layar */
    private static final float BASE_SCALE = 0.7f;

    private static final class Tab {
        final String id;
        final WebView web;
        boolean vis, desktop, loading, pressed, sized;
        int progress, zoom = 100;
        long downTime;
        int tz = 0, isc = 0;
        String errUrl;

        Tab(String id, WebView web) {
            this.id = id;
            this.web = web;
        }
    }

    private final Activity act;
    private final FrameLayout layer;
    private final TrackPad pad;
    private final Host host;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Map<String, Tab> tabs = new HashMap<>();
    private ValueCallback<Uri[]> fileCb;
    private float cssW = 1280f;
    private int seq;

    BrowserHost(Activity act, FrameLayout layer, TrackPad pad, Host host) {
        this.act = act;
        this.layer = layer;
        this.pad = pad;
        this.host = host;
    }

    /* ---------- tab ---------- */

    private static String q(String s) {
        return JSONObject.quote(s == null ? "" : s);
    }

    private Tab makeTab(final String id, WebView given) {
        final WebView web = given != null ? given : new WebView(act);
        final Tab t = new Tab(id, web);
        web.setBackgroundColor(Color.WHITE);
        web.setVisibility(View.INVISIBLE);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);   // tanpa "mode ringkasan" ala ponsel: skala mengikuti DPI desktop
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(web, true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String u) {
                t.errUrl = null;
                if (u.startsWith("http://") || u.startsWith("https://") || u.startsWith("about:")
                        || u.startsWith("data:") || u.startsWith("blob:") || u.startsWith("javascript:")) return false;
                if (u.startsWith("file:") || u.startsWith("content:")) return true;
                try {
                    act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u)));
                } catch (ActivityNotFoundException | SecurityException e) {
                    host.toast("Tidak ada aplikasi untuk membuka tautan");
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String u, Bitmap icon) {
                t.loading = true;
                t.progress = 5;
                emit(t);
            }

            @Override
            public void onPageFinished(WebView view, String u) {
                t.loading = false;
                t.progress = 100;
                emit(t);
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String u, boolean isReload) {
                emit(t);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req == null || !req.isForMainFrame()) return;
                String url = req.getUrl().toString();
                t.errUrl = url;
                String why = Build.VERSION.SDK_INT >= 23 && err != null ? String.valueOf(err.getDescription()) : "";
                String html = "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                        + "<style>body{font-family:sans-serif;background:#2b2b2b;color:#eee;padding:8% 7%}"
                        + "a{color:#e95420}h2{font-weight:500}small{color:#aaa;word-break:break-all}</style></head><body>"
                        + "<h2>Halaman tidak dapat dimuat</h2><p>" + escape(why) + "</p><p><small>" + escape(url)
                        + "</small></p><p><a href='" + escape(url) + "'>Coba lagi</a></p></body></html>";
                view.loadDataWithBaseURL(url, html, "text/html", "UTF-8", url);
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
                host.toast("Sertifikat situs tidak valid");
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int p) {
                if (p == t.progress) return;
                t.progress = p;
                if (p >= 100 || p % 8 == 0) emit(t);
            }

            @Override
            public void onReceivedTitle(WebView view, String title) {
                emit(t);
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                if (!isUserGesture || resultMsg == null) return false;
                if (tabs.size() >= MAX_TABS) {
                    host.toast("Terlalu banyak tab");
                    return false;
                }
                String nid = "n" + (++seq);
                Tab nt = makeTab(nid, null);
                tabs.put(nid, nt);
                setDesktop(nt, t.desktop, false);
                WebView.WebViewTransport tr = (WebView.WebViewTransport) resultMsg.obj;
                tr.setWebView(nt.web);
                resultMsg.sendToTarget();
                host.js("window.__brNew&&__brNew(" + q(t.id) + "," + q(nid) + ")");
                return true;
            }

            @Override
            public void onCloseWindow(WebView window) {
                for (Tab x : tabs.values()) {
                    if (x.web == window) {
                        host.js("window.__brClosed&&__brClosed(" + q(x.id) + ")");
                        return;
                    }
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try {
                    if (host.pickFile(params.createIntent())) return true;
                } catch (ActivityNotFoundException ignored) {
                    // jatuh ke bawah
                }
                fileCb = null;
                cb.onReceiveValue(null);
                host.toast("Pemilih berkas tidak tersedia");
                return false;
            }
        });

        web.setDownloadListener((u, userAgent, contentDisposition, mimetype, contentLength) -> {
            try {
                String name = URLUtil.guessFileName(u, contentDisposition, mimetype);
                DownloadManager.Request r = new DownloadManager.Request(Uri.parse(u));
                r.setMimeType(mimetype);
                r.addRequestHeader("User-Agent", userAgent);
                String ck = CookieManager.getInstance().getCookie(u);
                if (ck != null) r.addRequestHeader("Cookie", ck);
                r.setTitle(name);
                r.setDescription(u);
                r.allowScanningByMediaScanner();
                r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                ((DownloadManager) act.getSystemService(Activity.DOWNLOAD_SERVICE)).enqueue(r);
                host.js("window.__brDl&&__brDl(" + q(name) + ")");
            } catch (RuntimeException e) {
                host.toast("Unduhan gagal");
            }
        });

        layer.addView(web, new FrameLayout.LayoutParams(1, 1, Gravity.TOP | Gravity.LEFT));
        return t;
    }

    private static String escape(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("'", "&#39;").replace("\"", "&quot;");
    }

    private void emit(Tab t) {
        try {
            WebView w = t.web;
            JSONObject o = new JSONObject();
            String u = w.getUrl();
            String ti = w.getTitle();
            o.put("u", u == null ? "" : u);
            o.put("t", ti == null ? "" : ti);
            o.put("p", t.progress);
            o.put("l", t.loading);
            o.put("b", w.canGoBack());
            o.put("f", w.canGoForward());
            host.js("window.__brSt&&__brSt(" + q(t.id) + "," + o.toString() + ")");
        } catch (Exception ignored) {
            // laporan status gagal: diabaikan
        }
    }

    void create(String id, String url, boolean desktop) {
        if (tabs.containsKey(id) || tabs.size() >= MAX_TABS) return;
        Tab t = makeTab(id, null);
        tabs.put(id, t);
        setDesktop(t, desktop, false);
        if (url != null && !url.isEmpty()) t.web.loadUrl(url);
    }

    void close(String id) {
        Tab t = tabs.remove(id);
        if (t == null) return;
        destroy(t);
    }

    private void destroy(Tab t) {
        try {
            t.web.stopLoading();
            layer.removeView(t.web);
            t.web.destroy();
        } catch (RuntimeException ignored) {
            // sudah dibuang
        }
    }

    void destroyAll() {
        for (Tab t : tabs.values()) destroy(t);
        tabs.clear();
        if (fileCb != null) {
            fileCb.onReceiveValue(null);
            fileCb = null;
        }
    }

    void load(String id, String url) {
        Tab t = tabs.get(id);
        if (t == null || url == null || url.isEmpty()) return;
        t.errUrl = null;
        t.web.loadUrl(url);
    }

    void nav(String id, String cmd) {
        Tab t = tabs.get(id);
        if (t == null) return;
        if ("back".equals(cmd)) {
            t.errUrl = null;
            if (t.web.canGoBack()) t.web.goBack();
        } else if ("forward".equals(cmd)) {
            t.errUrl = null;
            if (t.web.canGoForward()) t.web.goForward();
        } else if ("reload".equals(cmd)) {
            if (t.errUrl != null) {
                String u = t.errUrl;
                t.errUrl = null;
                t.web.loadUrl(u);
            } else {
                t.web.reload();
            }
        } else if ("stop".equals(cmd)) {
            t.web.stopLoading();
        }
    }

    void setDesktop(Tab t, boolean on, boolean reload) {
        t.desktop = on;
        WebSettings s = t.web.getSettings();
        if (on) {
            String ua = WebSettings.getDefaultUserAgent(act);
            String ver = "120.0.0.0";
            int i = ua.indexOf("Chrome/");
            if (i >= 0) {
                int e = ua.indexOf(' ', i);
                ver = e > i ? ua.substring(i + 7, e) : ua.substring(i + 7);
            }
            s.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + ver + " Safari/537.36");
        } else {
            s.setUserAgentString(null);
        }
        if (reload) t.web.reload();
    }

    void desktop(String id, boolean on) {
        Tab t = tabs.get(id);
        if (t != null) setDesktop(t, on, true);
    }

    void zoom(String id, int dir) {
        Tab t = tabs.get(id);
        if (t == null) return;
        t.zoom = dir == 0 ? 100 : Math.max(30, Math.min(300, t.zoom + dir * 10));
        applyZoom(t);
        host.toast("Zoom " + t.zoom + "%");
    }

    void focus(String id) {
        Tab t = tabs.get(id);
        if (t != null && t.web.getVisibility() == View.VISIBLE) t.web.requestFocus();
    }

    /* ---------- posisi di jendela ---------- */

    private float scale() {
        int w = layer.getWidth();
        return w > 0 && cssW > 0 ? w / cssW : 1f;
    }

    void cssWidth(float w) {
        if (w > 0) cssW = w;
    }

    /** l,t,w,h dalam px CSS desktop. vis = area isi benar-benar terlihat (tidak tertutup apa pun). */
    void layout(String id, float l, float t, float w, float h, float cssWidth, boolean vis, boolean snap) {
        Tab tab = tabs.get(id);
        if (tab == null) return;
        if (cssWidth > 0) cssW = cssWidth;
        if (tab.vis && !vis && snap) capture(tab);
        /* tersembunyi: hanya ganti keterlihatan; ukuran dibekukan agar halaman tidak reflow gepeng */
        if (!vis && tab.sized) {
            if (tab.vis) tab.web.setVisibility(View.INVISIBLE);
            tab.vis = false;
            return;
        }
        if (vis) tab.sized = true;
        float k = scale();
        int px = Math.round(l * k), py = Math.round(t * k);
        int pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k));
        ViewGroup.LayoutParams raw = tab.web.getLayoutParams();
        if (raw instanceof FrameLayout.LayoutParams) {
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) raw;
            if (lp.leftMargin != px || lp.topMargin != py || lp.width != pw || lp.height != ph) {
                lp.gravity = Gravity.TOP | Gravity.LEFT;
                lp.leftMargin = px;
                lp.topMargin = py;
                lp.width = pw;
                lp.height = ph;
                tab.web.setLayoutParams(lp);
            }
        }
        applyZoom(tab);
        if (vis != tab.vis) tab.web.setVisibility(vis ? View.VISIBLE : View.INVISIBLE);
        tab.vis = vis;
    }

    /** Foto terakhir halaman, ditampilkan JavaScript selagi WebView disembunyikan (jendela lain menutupi). */
    private void capture(Tab t) {
        try {
            int w = t.web.getWidth(), h = t.web.getHeight();
            if (w <= 0 || h <= 0) return;
            float sc = Math.min(1f, 1600f / w);
            Bitmap bm = Bitmap.createBitmap(Math.max(1, (int) (w * sc)), Math.max(1, (int) (h * sc)), Bitmap.Config.RGB_565);
            Canvas c = new Canvas(bm);
            c.scale(sc, sc);
            /* WebView yang dipercepat perangkat keras tidak tergambar ke canvas biasa (hasilnya putih):
               sementara pakai lapisan perangkat lunak khusus untuk foto ini. */
            t.web.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
            t.web.draw(c);
            t.web.setLayerType(View.LAYER_TYPE_NONE, null);
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            bm.compress(Bitmap.CompressFormat.JPEG, 75, bo);
            bm.recycle();
            host.js("window.__brSnap&&__brSnap(" + q(t.id) + "," + q("data:image/jpeg;base64,"
                    + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP)) + ")");
        } catch (Throwable ignored) {
            // tanpa foto: area kosong saja
        }
    }

    /* ---------- kursor virtual -> mouse ---------- */

    private MotionEvent mouse(long down, int action, float x, float y, int buttons) {
        MotionEvent.PointerProperties[] pp = {new MotionEvent.PointerProperties()};
        pp[0].id = 0;
        pp[0].toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords[] pc = {new MotionEvent.PointerCoords()};
        pc[0].x = x;
        pc[0].y = y;
        pc[0].pressure = buttons != 0 ? 1f : 0f;
        pc[0].size = 1f;
        return MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, 1, pp, pc, 0, buttons, 1f, 1f, 0, 0,
                InputDevice.SOURCE_MOUSE, 0);
    }

    /* klik kiri dikirim sebagai sentuhan jari: WebView pasti menjalankan klik/tautan dari urutan DOWN-MOVE-UP */
    private void touch(Tab t, int action, float x, float y) {
        MotionEvent.PointerProperties[] pp = {new MotionEvent.PointerProperties()};
        pp[0].id = 0;
        pp[0].toolType = MotionEvent.TOOL_TYPE_FINGER;
        MotionEvent.PointerCoords[] pc = {new MotionEvent.PointerCoords()};
        pc[0].x = x;
        pc[0].y = y;
        pc[0].pressure = 1f;
        pc[0].size = 1f;
        MotionEvent e = MotionEvent.obtain(t.downTime, SystemClock.uptimeMillis(), action, 1, pp, pc, 0, 0,
                1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0);
        t.web.dispatchTouchEvent(e);
        e.recycle();
    }

    private void generic(Tab t, int action, float x, float y, int buttons, int actionButton) {
        MotionEvent e = mouse(t.downTime, action, x, y, buttons);
        t.web.dispatchGenericMotionEvent(e);
        e.recycle();
    }

    void ptr(String id, String act, float x, float y, int btn) {
        Tab t = tabs.get(id);
        if (t == null || t.web.getVisibility() != View.VISIBLE) return;
        float k = scale();
        float px = x * k, py = y * k;
        if ("hover".equals(act)) {
            if (!t.pressed) generic(t, MotionEvent.ACTION_HOVER_MOVE, px, py, 0, 0);
        } else if ("down".equals(act)) {
            /* klik kanan tidak dikirim ke halaman: menu klik kanan dibuat JS dari hasil brHit */
            if (btn == 2) return;
            t.web.requestFocus();
            t.downTime = SystemClock.uptimeMillis();
            t.pressed = true;
            touch(t, MotionEvent.ACTION_DOWN, px, py);
        } else if ("move".equals(act)) {
            if (t.pressed) touch(t, MotionEvent.ACTION_MOVE, px, py);
        } else if ("up".equals(act)) {
            if (btn == 2 || !t.pressed) return;
            t.pressed = false;
            touch(t, MotionEvent.ACTION_UP, px, py);
        }
    }

    /** Ukuran teks halaman mengikuti DPI desktop (scale) dikali zoom pengguna. */
    /* Skala awal halaman = (px desktop fisik) / kerapatan Android, sehingga 1 px halaman = 1 px desktop.
       Zoom pengguna tetap lewat text zoom. Skala awal baru berlaku setelah halaman dimuat ulang. */
    private void applyZoom(Tab t) {
        float dens = act.getResources().getDisplayMetrics().density;
        int isc = Math.max(20, Math.min(500, Math.round(scale() / dens * 100f * BASE_SCALE)));
        if (isc != t.isc) {
            t.isc = isc;
            t.web.setInitialScale(isc);
            if (t.web.getUrl() != null) t.web.reload();
        }
        int tz = Math.max(30, Math.min(400, t.zoom));
        if (tz != t.tz) {
            t.tz = tz;
            t.web.getSettings().setTextZoom(tz);
        }
    }

    void wheel(String id, float x, float y, float dx, float dy) {
        Tab t = tabs.get(id);
        if (t == null || t.web.getVisibility() != View.VISIBLE) return;
        float k = scale();
        ViewConfiguration vc = ViewConfiguration.get(act);
        float dens = act.getResources().getDisplayMetrics().density;
        float fv = Build.VERSION.SDK_INT >= 26 ? vc.getScaledVerticalScrollFactor() : 48f * dens;
        float fh = Build.VERSION.SDK_INT >= 26 ? vc.getScaledHorizontalScrollFactor() : 48f * dens;
        MotionEvent.PointerProperties[] pp = {new MotionEvent.PointerProperties()};
        pp[0].id = 0;
        pp[0].toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords[] pc = {new MotionEvent.PointerCoords()};
        pc[0].x = x * k;
        pc[0].y = y * k;
        pc[0].setAxisValue(MotionEvent.AXIS_VSCROLL, -(dy * k) / Math.max(1f, fv));
        pc[0].setAxisValue(MotionEvent.AXIS_HSCROLL, (dx * k) / Math.max(1f, fh));
        MotionEvent e = MotionEvent.obtain(SystemClock.uptimeMillis(), SystemClock.uptimeMillis(), MotionEvent.ACTION_SCROLL,
                1, pp, pc, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_MOUSE, 0);
        t.web.dispatchGenericMotionEvent(e);
        e.recycle();
    }

    /** Tautan/gambar di bawah kursor terakhir (untuk menu klik kanan). Dipanggil dari thread jembatan. */
    String hit(final String id) {
        return onUi(() -> {
            Tab t = tabs.get(id);
            JSONObject o = new JSONObject();
            if (t != null) {
                WebView.HitTestResult r = t.web.getHitTestResult();
                o.put("t", r.getType());
                o.put("u", r.getExtra() == null ? "" : r.getExtra());
            }
            return o.toString();
        }, "{}");
    }

    private <T> T onUi(final Callable<T> c, T def) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            try {
                return c.call();
            } catch (Exception e) {
                return def;
            }
        }
        FutureTask<T> f = new FutureTask<>(c);
        ui.post(f);
        try {
            return f.get(500, TimeUnit.MILLISECONDS);
        } catch (Exception e) {
            return def;
        }
    }

    /** Kursor panah digambar oleh TrackPad (lapisan teratas) karena WebView menutupi kursor di DOM. */
    void cursor(boolean on, float x, float y, float size, float hx, float hy, String kind) {
        float k = scale();
        /* TrackPad menutupi seluruh layar, sedangkan desktop bisa lebih kecil (W×H) dan di tengah: tambahkan offsetnya */
        float ox = layer.getLeft(), oy = layer.getTop();
        pad.setNativeCursor(on, ox + x * k, oy + y * k, size * k, hx * k, hy * k, kind);
    }

    boolean onFileResult(int resultCode, Intent data) {
        if (fileCb == null) return false;
        fileCb.onReceiveValue(resultCode == Activity.RESULT_OK && data != null
                ? WebChromeClient.FileChooserParams.parseResult(resultCode, data) : null);
        fileCb = null;
        return true;
    }
}
