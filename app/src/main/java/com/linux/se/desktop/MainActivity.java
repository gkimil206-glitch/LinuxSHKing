package com.linux.se.desktop;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.ActivityNotFoundException;
import android.content.res.Configuration;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.StatFs;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.util.Base64;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Shell tipis: menampilkan desktop dari assets/desktop.html di layar penuh.
 * Lapisan TrackPad menutupi WebView dan menjadi satu-satunya penerima sentuhan (kursor virtual).
 * Pengaturan dan wallpaper disimpan ke /sdcard/.LinuxSHKing lewat Store.
 */
public class MainActivity extends Activity {

    private static final int FILE_CHOOSER_REQUEST = 41;
    private static final int STORAGE_REQUEST = 42;
    private static final int WALL_REQUEST = 43;
    private static final int AVATAR_REQUEST = 44;
    private static final int PICK_REQUEST = 46;
    private volatile int pickSeq;
    private static final int BROWSER_FILE_REQUEST = 45;

    private WebView web;
    private TrackPad pad;
    private FrameLayout rootView, layer;
    private BrowserHost browser;
    private Store store;
    private String dataDirPath = "";
    private final Map<String, ShellSession> shells = new HashMap<>();
    private ValueCallback<Uri[]> fileChooserCallback;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private String lastSource = "";
    private Boolean lastStorage = null;
    private int layoutW = 0, layoutH = 0;   // batas tampilan logis dari pengaturan (0 = ikuti layar)

    private final ShellSession.Sink shSink = new ShellSession.Sink() {
        @Override
        public void out(final String id, final String text) {
            ui.post(() -> runJs("window.__shOut&&window.__shOut(" + JSONObject.quote(id) + ","
                    + JSONObject.quote(text) + ")"));
        }

        @Override
        public void exit(final String id, final int code) {
            synchronized (shells) {
                shells.remove(id);
            }
            ui.post(() -> runJs("window.__shExit&&window.__shExit(" + JSONObject.quote(id) + "," + code + ")"));
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);

        store = new Store(this);
        dataDirPath = getApplicationInfo().dataDir;

        // Edge-to-edge sampai ke area notch / cutout.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        } else if (Build.VERSION.SDK_INT >= 28) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }

        web = new WebView(this);
        web.setBackgroundColor(0xFF1D1D1F);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(false);       // data pengguna hanya lewat berkas /sdcard/.LinuxSHKing
        s.setDatabaseEnabled(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setAllowFileAccess(true);          // hanya untuk file:///android_asset
        s.setAllowContentAccess(true);
        s.setSaveFormData(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        // Dibutuhkan agar meta viewport "width=N" (kerapatan layar virtual) dihormati.
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        // Cookie dipakai bersama oleh semua WebView; desktop sendiri hanya memuat berkas lokal, tab browser butuh cookie.
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
                fileChooserCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (ActivityNotFoundException e) {
                    fileChooserCallback = null;
                    callback.onReceiveValue(null);
                    toastUi("Pemilih berkas tidak tersedia");
                    return false;
                }
            }
        });
        web.setWebViewClient(new WebViewClient() {
            /* berkas yang dipilih lewat pemilih native dibaca desktop lewat fetch("https://linuxshking.pick/ID") */
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, android.webkit.WebResourceRequest req) {
                Uri u = req == null ? null : req.getUrl();
                if (u != null && "linuxshking.pick".equals(u.getHost())) {
                    android.webkit.WebResourceResponse r = store.pickedResponse(u.getLastPathSegment());
                    if (r != null) return r;
                }
                return super.shouldInterceptRequest(view, req);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url.startsWith("file:///android_asset/")) return false;
                openUrl(url);   // semua tautan web dibuka di browser sistem
                return true;
            }
        });
        web.addJavascriptInterface(new AndroidBridge(), "Android");

        pad = new TrackPad(this, new TrackPad.Sink() {
            @Override
            public void js(String code) {
                runJs(code);
            }

            @Override
            public void haptic() {
                vibrate();
            }
        });
        pad.setVisibility(View.GONE);   // JavaScript menyalakannya sesuai pengaturan

        FrameLayout root = new FrameLayout(this);
        rootView = root;
        root.setBackgroundColor(0xFF000000);   // area di luar batas W×H tampil hitam
        layer = new FrameLayout(this);          // tab browser (WebView asli) menempel di sini, di atas desktop dan di bawah TrackPad
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(layer, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(pad, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        browser = new BrowserHost(this, layer, pad, new BrowserHost.Host() {
            @Override
            public void js(String code) {
                ui.post(() -> runJs(code));
            }

            @Override
            public void toast(String msg) {
                toastUi(msg);
            }

            @Override
            public boolean pickFile(Intent intent) {
                try {
                    startActivityForResult(intent, BROWSER_FILE_REQUEST);
                    return true;
                } catch (ActivityNotFoundException e) {
                    return false;
                }
            }
        });
        root.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (r - l != or - ol || b - t != ob - ot) applyLayout();
        });

        getWindow().getDecorView().setOnApplyWindowInsetsListener((v, ins) -> {
            pushInsets(ins);
            return ins;
        });

        setContentView(root);
        applyLayout();
        setImmersive();
        web.loadUrl("file:///android_asset/desktop.html");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (fileChooserCallback != null) {
                fileChooserCallback.onReceiveValue(resultCode == RESULT_OK && data != null
                        ? WebChromeClient.FileChooserParams.parseResult(resultCode, data) : null);
                fileChooserCallback = null;
            }
            return;
        }
        if (requestCode == BROWSER_FILE_REQUEST) {
            if (browser != null) browser.onFileResult(resultCode, data);
            return;
        }
        if (requestCode == PICK_REQUEST) {
            final List<Uri> uris = new ArrayList<>();
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    for (int k = 0; k < data.getClipData().getItemCount(); k++) uris.add(data.getClipData().getItemAt(k).getUri());
                } else if (data.getData() != null) {
                    uris.add(data.getData());
                }
            }
            if (uris.isEmpty()) {
                runJs("window.__filesPicked&&window.__filesPicked('[]')");
                return;
            }
            new Thread(() -> {
                store.clearPicked();
                JSONArray arr = new JSONArray();
                for (Uri u : uris) {
                    JSONObject o = store.savePicked(u, "p" + (++pickSeq));
                    if (o != null) arr.put(o);
                }
                final String js = "window.__filesPicked&&window.__filesPicked(" + JSONObject.quote(arr.toString()) + ")";
                ui.post(() -> runJs(js));
            }, "linuxshking-pick").start();
            return;
        }
        if (requestCode == AVATAR_REQUEST) {
            final Uri uri = (resultCode == RESULT_OK && data != null) ? data.getData() : null;
            if (uri == null) {
                runJs("window.__avatarPicked&&window.__avatarPicked('','')");
                return;
            }
            new Thread(() -> {
                final String path = store.saveCopy(uri, "profile", "avatar");
                final String name = store.displayName(uri);
                ui.post(() -> runJs("window.__avatarPicked&&window.__avatarPicked("
                        + JSONObject.quote(path) + "," + JSONObject.quote(name) + ")"));
            }, "droiddesk-avatar").start();
            return;
        }
        if (requestCode == WALL_REQUEST) {
            final Uri uri = (resultCode == RESULT_OK && data != null) ? data.getData() : null;
            if (uri == null) {
                runJs("window.__wallPicked&&window.__wallPicked('','')");
                return;
            }
            new Thread(() -> {
                final String path = store.saveWallpaper(uri);
                final String name = store.displayName(uri);
                ui.post(() -> runJs("window.__wallPicked&&window.__wallPicked("
                        + JSONObject.quote(path) + "," + JSONObject.quote(name) + ")"));
            }, "droiddesk-wall").start();
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    /* Inset horizontal (notch/cutout) diabaikan di JavaScript: UI selebar layar penuh. Inset atas
       dan bawah tetap dikirim agar bilah status dan gesture bar tidak menutupi UI. */
    private void pushInsets(WindowInsets ins) {
        float d = getResources().getDisplayMetrics().density;
        int t = 0, b = 0;
        if (Build.VERSION.SDK_INT >= 28) {
            DisplayCutout c = ins.getDisplayCutout();
            if (c != null) {
                t = c.getSafeInsetTop();
                b = c.getSafeInsetBottom();
            }
        }
        b = Math.max(b, ins.getSystemWindowInsetBottom());
        final String js = "window.__insets&&window.__insets(" + (t / d) + ",0," + (b / d) + ",0)";
        ui.post(() -> runJs(js));
    }

    /* Sumber input: jari (layar sentuh) atau trackpad/mouse. Dikirim ke JS hanya saat berubah. */
    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        noteSource(ev);
        return super.dispatchTouchEvent(ev);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent ev) {
        noteSource(ev);
        return super.dispatchGenericMotionEvent(ev);
    }

    private void noteSource(MotionEvent ev) {
        int src = ev.getSource();
        boolean pad = ev.getToolType(0) == MotionEvent.TOOL_TYPE_MOUSE
                || (src & InputDevice.SOURCE_MOUSE) == InputDevice.SOURCE_MOUSE
                || (src & InputDevice.SOURCE_TOUCHPAD) == InputDevice.SOURCE_TOUCHPAD;
        String now = pad ? "pad" : "touch";
        if (now.equals(lastSource)) return;
        lastSource = now;
        ui.post(() -> runJs("window.__src&&window.__src('" + now + "')"));
    }

    /** Dipanggil saat kembali dari layar pengaturan izin: bila izin baru aktif, pindahkan data ke /sdcard. */
    @Override
    protected void onResume() {
        super.onResume();
        boolean now = hasStorage();
        if (lastStorage == null) {
            lastStorage = now;
            return;
        }
        if (now == lastStorage) return;
        lastStorage = now;
        if (now) {
            toastUi("Izin penyimpanan aktif. Memindahkan pengaturan ke /sdcard…");
            new Thread(() -> {
                store.migrateFromPrivate();
                ui.post(() -> runJs("window.__storageChanged&&window.__storageChanged(true)"));
            }, "droiddesk-migrate").start();
        } else {
            runJs("window.__storageChanged&&window.__storageChanged(false)");
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) setImmersive();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.desk&&window.desk.back()", value -> {
            if ("false".equals(value)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        if (fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(null);
            fileChooserCallback = null;
        }
        synchronized (shells) {
            for (ShellSession s : shells.values()) s.stop();
            shells.clear();
        }
        if (browser != null) browser.destroyAll();
        if (web != null) {
            web.clearHistory();
            web.clearCache(true);
            web.clearFormData();
        }
        super.onDestroy();
    }

    private void runJs(String js) {
        if (web != null) web.evaluateJavascript(js, null);
    }

    private void setImmersive() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    /* Cookie dan penyimpanan web selalu dibersihkan; data LinuxSHKing hanya di /sdcard/.LinuxSHKing. */
    private void wipeWebData() {
        CookieManager cm = CookieManager.getInstance();
        cm.removeAllCookies(null);
        cm.flush();
        WebStorage.getInstance().deleteAllData();
    }

    private void openUrl(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (ActivityNotFoundException e) {
            toastUi("Tidak ada aplikasi untuk membuka tautan");
        }
    }

    private void toastUi(final String msg) {
        ui.post(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show());
    }

    private void vibrate() {
        Vibrator vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        if (vibrator == null || !vibrator.hasVibrator()) return;
        if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createOneShot(12, 45));
        else vibrator.vibrate(12);
    }

    private static Bitmap toBitmap(Drawable d, int px) {
        Bitmap b = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        d.setBounds(0, 0, px, px);
        d.draw(c);
        return b;
    }

    /* ---------- tata letak, izin penyimpanan, dan kata sandi ---------- */

    /**
     * Terapkan batas tampilan W×H (px logis). Bila W dan H diisi, desktop dibuat muat penuh di layar dengan
     * perbandingan W:H tetap (sisanya hitam, di tengah). Tinggi = 0 berarti mengikuti tinggi layar.
     * Desktop, lapisan browser, dan TrackPad selalu memakai bingkai yang sama.
     */
    private void applyLayout() {
        if (web == null || pad == null || layer == null) return;
        int sw = rootView != null && rootView.getWidth() > 0 ? rootView.getWidth()
                : getResources().getDisplayMetrics().widthPixels;
        int sh = rootView != null && rootView.getHeight() > 0 ? rootView.getHeight()
                : getResources().getDisplayMetrics().heightPixels;
        int vw = ViewGroup.LayoutParams.MATCH_PARENT, vh = ViewGroup.LayoutParams.MATCH_PARENT;
        int grav = Gravity.CENTER;
        if (layoutW > 0 && layoutH > 0) {
            float sc = Math.min(sw / (float) layoutW, sh / (float) layoutH);
            vw = Math.max(1, Math.round(layoutW * sc));
            vh = Math.max(1, Math.round(layoutH * sc));
        }
        /* desktop dan tab browser ikut ukuran W×H di tengah layar */
        View[] vs = {web, layer};
        for (View v : vs) v.setLayoutParams(new FrameLayout.LayoutParams(vw, vh, grav));
        /* trackpad selalu menutupi seluruh layar, termasuk area hitam di kiri/kanan/atas/bawah */
        pad.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        applyLayout();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != STORAGE_REQUEST) return;
        // Android 11+: terminal butuh "Akses semua berkas", apa pun hasil dialog izin media
        if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) openAllFiles();
    }

    /** Dialog izin runtime (Android 6–10, izin media Android 13+) lalu layar "Akses semua berkas" (Android 11+). */
    private void startStorageFlow() {
        if (hasStorage()) {
            toastUi("Izin penyimpanan sudah aktif");
            return;
        }
        List<String> need = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 33) {
            String[] media = {android.Manifest.permission.READ_MEDIA_IMAGES, android.Manifest.permission.READ_MEDIA_VIDEO,
                    android.Manifest.permission.READ_MEDIA_AUDIO};
            for (String m : media) {
                if (checkSelfPermission(m) != PackageManager.PERMISSION_GRANTED) need.add(m);
            }
        } else if (Build.VERSION.SDK_INT >= 23 && Build.VERSION.SDK_INT < 30) {
            String[] old = {android.Manifest.permission.READ_EXTERNAL_STORAGE, android.Manifest.permission.WRITE_EXTERNAL_STORAGE};
            for (String m : old) {
                if (checkSelfPermission(m) != PackageManager.PERMISSION_GRANTED) need.add(m);
            }
        }
        if (!need.isEmpty()) {
            toastUi("Izinkan akses pada dialog yang muncul");
            requestPermissions(need.toArray(new String[0]), STORAGE_REQUEST);
        } else if (Build.VERSION.SDK_INT >= 30) {
            toastUi("Aktifkan \"Izinkan akses semua berkas\" untuk LinuxSHKing");
            openAllFiles();
        }
    }

    private boolean hasStorage() {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        return checkSelfPermission(android.Manifest.permission.READ_EXTERNAL_STORAGE)
                == PackageManager.PERMISSION_GRANTED;
    }

    /** Android 11+: buka layar MANAGE_EXTERNAL_STORAGE ("Akses semua berkas") bila belum diizinkan. */
    private void openAllFilesIfNeeded() {
        if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) openAllFiles();
    }

    private void openAllFiles() {
        try {
            startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.parse("package:" + getPackageName())));
        } catch (ActivityNotFoundException e) {
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
            } catch (ActivityNotFoundException e2) {
                toastUi("Buka Pengaturan > Aplikasi > LinuxSHKing > Izin");
            }
        }
    }

    /** Hash kata sandi layar kunci: SHA-256 dengan salt dan 20.000 putaran. Hanya hash yang disimpan. */
    static String passHash(String salt, String pass) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] b = ((salt == null ? "" : salt) + ":" + (pass == null ? "" : pass)).getBytes(StandardCharsets.UTF_8);
            for (int i = 0; i < 20000; i++) b = md.digest(b);
            StringBuilder sb = new StringBuilder();
            for (byte x : b) sb.append(String.format("%02x", x));
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    /** Fitur Android yang dipanggil langsung oleh JavaScript (window.Android). */
    final class AndroidBridge {

        /** Sesi login disimpan di SharedPreferences "linuxshking" (tetap ada setelah aplikasi ditutup). */
        @JavascriptInterface
        public String spGet(String key) {
            return getSharedPreferences("linuxshking", MODE_PRIVATE).getString("js_" + key, "");
        }

        @JavascriptInterface
        public void spSet(String key, String value) {
            getSharedPreferences("linuxshking", MODE_PRIVATE).edit()
                    .putString("js_" + key, value == null ? "" : value).apply();
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) return;
            ui.post(() -> MainActivity.this.openUrl(url));
        }

        @JavascriptInterface
        public void keyboard(final boolean visible) {
            ui.post(() -> {
                InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                if (visible) {
                    web.requestFocus();
                    imm.showSoftInput(web, InputMethodManager.SHOW_IMPLICIT);
                } else {
                    imm.hideSoftInputFromWindow(web.getWindowToken(), 0);
                }
            });
        }

        @JavascriptInterface
        public void haptic() {
            ui.post(MainActivity.this::vibrate);
        }

        @JavascriptInterface
        public void exit() {
            ui.post(MainActivity.this::finish);
        }

        @JavascriptInterface
        public void brightness(float value) {
            ui.post(() -> {
                WindowManager.LayoutParams params = getWindow().getAttributes();
                params.screenBrightness = Math.max(0.15f, Math.min(1f, value));
                getWindow().setAttributes(params);
            });
        }

        /** Mengaktifkan / menonaktifkan kursor virtual (lapisan TrackPad). */
        @JavascriptInterface
        public void setPad(final boolean on) {
            ui.post(() -> pad.setVisibility(on ? View.VISIBLE : View.GONE));
        }

        /** Apakah LinuxSHKing sudah boleh membaca dan menulis penyimpanan bersama (/sdcard). */
        @JavascriptInterface
        public boolean storage() {
            return hasStorage();
        }

        /**
         * Minta izin penyimpanan sesuai versi Android:
         * - Android 10 (API 29) dan lebih lama: READ/WRITE_EXTERNAL_STORAGE.
         * - Android 11+ (API 30): MANAGE_EXTERNAL_STORAGE lewat layar "Akses semua berkas".
         * - Android 13+ (API 33): izin media (gambar, video, audio) lalu layar MANAGE_EXTERNAL_STORAGE.
         */
        @JavascriptInterface
        public void requestStorage() {
            ui.post(MainActivity.this::startStorageFlow);
        }

        /* ---------- pengaturan & wallpaper di /sdcard/.LinuxSHKing ---------- */

        @JavascriptInterface
        public void openLsk() {
            MainActivity.this.runOnUiThread(() -> {
                android.content.Intent i = new android.content.Intent();
                i.setClassName("com.linux.se", "com.linux.se.MainActivity");
                MainActivity.this.startActivity(i);
            });
        }

        @JavascriptInterface
        public void openLinuxTerminal() {
            ui.post(() -> {
                Intent i = new Intent();
                i.setClassName(getPackageName(), "com.linux.se.MainActivity");
                i.putExtra("fromEmu", true);
                // angkat terminal yang sudah ada ke depan (sesi & riwayat tetap)
                i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                startActivity(i);
            });
        }

        @JavascriptInterface
        public String appLang() {
            String l = MainActivity.this.getIntent().getStringExtra("lang");
            return l == null ? "" : l;
        }

        @JavascriptInterface
        public String readConfig() {
            return store.readConfig();
        }

        @JavascriptInterface
        public boolean writeConfig(String json) {
            return store.writeConfig(json);
        }

        @JavascriptInterface
        public String configPath() {
            return store.configPath();
        }

        @JavascriptInterface
        public String dataDir() {
            return dataDirPath;
        }

        /** Mengembalikan wallpaper sebagai data URL (sinkron). Kosong bila gagal. */
        @JavascriptInterface
        public String readImage(String path) {
            return store.readImage(path);
        }

        /** Membuka pemilih gambar. Hasilnya dikirim ke window.__wallPicked(path, nama). */
        @JavascriptInterface
        public void pickWallpaper() {
            ui.post(() -> {
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.setType("image/*");
                i.addCategory(Intent.CATEGORY_OPENABLE);
                try {
                    startActivityForResult(i, WALL_REQUEST);
                } catch (ActivityNotFoundException e) {
                    runJs("window.__wallPicked&&window.__wallPicked('','')");
                    toastUi("Pemilih gambar tidak tersedia");
                }
            });
        }

        /* ---------- shell asli ---------- */

        /** Memulai shell sh baru untuk satu jendela Terminal. Direktori awal: folder aplikasi. */
        @JavascriptInterface
        public boolean shStart(final String id, final String dir) {
            String start = (dir == null || dir.isEmpty()) ? dataDirPath : dir;
            ShellSession s = new ShellSession(id, shSink);
            if (!s.start(start, dataDirPath, store.rootPath())) return false;
            synchronized (shells) {
                ShellSession old = shells.put(id, s);
                if (old != null) old.stop();
            }
            return true;
        }

        @JavascriptInterface
        public void shWrite(final String id, final String line) {
            ShellSession s;
            synchronized (shells) {
                s = shells.get(id);
            }
            if (s != null) s.write(line);
        }

        @JavascriptInterface
        public void shStop(final String id) {
            ShellSession s;
            synchronized (shells) {
                s = shells.remove(id);
            }
            if (s != null) s.stop();
        }

        /** Batas tampilan logis: lebar W dan tinggi H (px). H = 0 berarti tinggi mengikuti layar. */
        @JavascriptInterface
        public void setLayout(final int w, final int h) {
            layoutW = w;
            layoutH = h;
            ui.post(MainActivity.this::applyLayout);
        }

        /** Info perangkat asli (JSON): merek, model, versi Android, RAM, dan penyimpanan internal. */
        @JavascriptInterface
        public String deviceInfo() {
            JSONObject o = new JSONObject();
            try {
                o.put("brand", Build.MANUFACTURER);
                o.put("model", Build.MODEL);
                o.put("android", Build.VERSION.RELEASE);
                o.put("sdk", Build.VERSION.SDK_INT);
                ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
                if (am != null) {
                    ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                    am.getMemoryInfo(mi);
                    o.put("ram", mi.totalMem);
                    o.put("ramFree", mi.availMem);
                }
                StatFs st = new StatFs(Environment.getDataDirectory().getPath());
                o.put("rom", st.getTotalBytes());
                o.put("romFree", st.getAvailableBytes());
            } catch (Exception ignored) {
                // nilai yang gagal dibaca dibiarkan kosong
            }
            return o.toString();
        }

        /** Memilih foto profil. Hasilnya: window.__avatarPicked(path, nama). */
        /** Pemilih berkas native (ACTION_GET_CONTENT). Hasil: window.__filesPicked(json). */
        @JavascriptInterface
        public void pickFiles(final String accept, final boolean multiple) {
            ui.post(() -> {
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                List<String> mimes = new ArrayList<>();
                if (accept != null) {
                    for (String t : accept.split(",")) {
                        String x = t.trim();
                        if (x.contains("/")) mimes.add(x);
                    }
                }
                if (mimes.isEmpty()) i.setType("*/*");
                else if (mimes.size() == 1) i.setType(mimes.get(0));
                else { i.setType("*/*"); i.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0])); }
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
                try {
                    startActivityForResult(i, PICK_REQUEST);
                } catch (ActivityNotFoundException e) {
                    runJs("window.__filesPicked&&window.__filesPicked('[]')");
                }
            });
        }

        @JavascriptInterface
        public void dropPicked(String id) {
            store.dropPicked(id);
        }

        /** Isi folder D: (/sdcard) untuk penjelajah berkas, hanya baca. */
        @JavascriptInterface
        public String listDir(String path) {
            return hasStorage() ? store.listDir(path) : "null";
        }

        /** Path kanonik akar penyimpanan bersama. Listing Android memakai path ini, bukan /sdcard. */
        @JavascriptInterface
        public String sharedRoot() {
            try {
                return android.os.Environment.getExternalStorageDirectory().getCanonicalPath();
            } catch (Exception e) {
                return "/sdcard";
            }
        }

        /** Isi berkas di penyimpanan bersama (base64, maks 32 MB). Kosong bila gagal. */
        @JavascriptInterface
        public String readShared(String path) {
            if (!hasStorage()) return "";
            return store.readSharedBase64(path == null ? "" : path);
        }

        /** Operasi berkas di /sdcard (lihat Store.fsOp). Hasil "" bila berhasil. */
        @JavascriptInterface
        public String fsOp(String op, String a, String b) {
            if (!hasStorage()) return "Izin penyimpanan belum diberikan";
            return store.fsOp(op == null ? "" : op, a == null ? "" : a, b == null ? "" : b);
        }

        @JavascriptInterface
        public void pickAvatar() {
            ui.post(() -> {
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.setType("image/*");
                i.addCategory(Intent.CATEGORY_OPENABLE);
                try {
                    startActivityForResult(i, AVATAR_REQUEST);
                } catch (ActivityNotFoundException e) {
                    runJs("window.__avatarPicked&&window.__avatarPicked('','')");
                    toastUi("Pemilih gambar tidak tersedia");
                }
            });
        }

        /** Muat ulang desktop (dipakai bila WebView menolak mengubah lebar tampilan secara langsung). */
        @JavascriptInterface
        public void reloadPage() {
            ui.post(() -> web.reload());
        }

        @JavascriptInterface
        public void copy(final String text) {
            ui.post(() -> {
                android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(android.content.ClipData.newPlainText("LinuxSHKing", text));
                toastUi("Disalin");
            });
        }

        @JavascriptInterface
        public void setCssWidth(final float w) {
            ui.post(() -> browser.cssWidth(w));
        }

        /* ---------- browser di dalam jendela (BrowserHost) ---------- */

        @JavascriptInterface
        public void brCreate(final String id, final String url, final boolean desktop) {
            ui.post(() -> browser.create(id, url, desktop));
        }

        @JavascriptInterface
        public void brClose(final String id) {
            ui.post(() -> browser.close(id));
        }

        @JavascriptInterface
        public void brLoad(final String id, final String url) {
            ui.post(() -> browser.load(id, url));
        }

        @JavascriptInterface
        public void brNav(final String id, final String cmd) {
            ui.post(() -> browser.nav(id, cmd));
        }

        @JavascriptInterface
        public void brLayout(final String id, final float l, final float t, final float w, final float h,
                             final float cssW, final boolean vis, final boolean snap) {
            ui.post(() -> browser.layout(id, l, t, w, h, cssW, vis, snap));
        }

        @JavascriptInterface
        public void brPtr(final String id, final String act, final float x, final float y, final int btn) {
            ui.post(() -> browser.ptr(id, act, x, y, btn));
        }

        @JavascriptInterface
        public void brWheel(final String id, final float x, final float y, final float dx, final float dy) {
            ui.post(() -> browser.wheel(id, x, y, dx, dy));
        }

        @JavascriptInterface
        public String brHit(final String id) {
            return browser.hit(id);
        }

        @JavascriptInterface
        public void brZoom(final String id, final int dir) {
            ui.post(() -> browser.zoom(id, dir));
        }

        @JavascriptInterface
        public void brDesktop(final String id, final boolean on) {
            ui.post(() -> browser.desktop(id, on));
        }

        @JavascriptInterface
        public void brFocus(final String id) {
            ui.post(() -> browser.focus(id));
        }

        @JavascriptInterface
        public void brCur(final boolean on, final float x, final float y, final float size, final float hx, final float hy, final String kind) {
            ui.post(() -> browser.cursor(on, x, y, size, hx, hy, kind));
        }

        @JavascriptInterface
        public String hashPass(String salt, String pass) {
            return passHash(salt, pass);
        }

        @JavascriptInterface
        public boolean checkPass(String salt, String pass, String hash) {
            return passHash(salt, pass).equals(hash);
        }

        /* ---------- aplikasi Android & perintah lama ---------- */

        /** Daftar aplikasi Android yang bisa dibuka (dikirim ke window.__appList). */
        @JavascriptInterface
        public void listApps() {
            new Thread(() -> {
                final PackageManager pm = getPackageManager();
                Intent q = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
                List<ResolveInfo> found = pm.queryIntentActivities(q, 0);
                List<ResolveInfo> list = new ArrayList<>();
                for (ResolveInfo ri : found) {
                    if (!getPackageName().equals(ri.activityInfo.packageName)) list.add(ri);
                }
                Collections.sort(list, new Comparator<ResolveInfo>() {
                    @Override
                    public int compare(ResolveInfo a, ResolveInfo b) {
                        return a.loadLabel(pm).toString().compareToIgnoreCase(b.loadLabel(pm).toString());
                    }
                });
                JSONArray out = new JSONArray();
                for (ResolveInfo ri : list) {
                    try {
                        JSONObject o = new JSONObject();
                        o.put("p", ri.activityInfo.packageName);
                        o.put("n", ri.loadLabel(pm).toString());
                        Bitmap bmp = toBitmap(ri.loadIcon(pm), 96);
                        ByteArrayOutputStream bo = new ByteArrayOutputStream();
                        bmp.compress(Bitmap.CompressFormat.PNG, 90, bo);
                        o.put("i", "data:image/png;base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP));
                        out.put(o);
                    } catch (Exception ignored) {
                        // lewati aplikasi yang ikonnya gagal dibaca
                    }
                }
                final String json = out.toString();
                ui.post(() -> runJs("window.__appList&&window.__appList(" + JSONObject.quote(json) + ")"));
            }, "droiddesk-apps").start();
        }

        /** Membuka aplikasi Android berdasarkan nama paket. */
        @JavascriptInterface
        public void launch(final String pkg) {
            ui.post(() -> {
                Intent i = getPackageManager().getLaunchIntentForPackage(pkg);
                if (i == null) {
                    toastUi("Aplikasi tidak dapat dibuka");
                    return;
                }
                try {
                    startActivity(i);
                } catch (ActivityNotFoundException e) {
                    toastUi("Aplikasi tidak dapat dibuka");
                }
            });
        }

        /** Satu perintah shell sekali jalan (dipakai perintah "system"). */
        @JavascriptInterface
        public void exec(final String id, final String command) {
            new Thread(() -> {
                StringBuilder output = new StringBuilder();
                int code;
                try {
                    Process process = new ProcessBuilder("sh", "-c", command)
                            .directory(new java.io.File(dataDirPath))
                            .redirectErrorStream(true).start();
                    process.getOutputStream().close();
                    try (BufferedReader reader = new BufferedReader(
                            new InputStreamReader(process.getInputStream()))) {
                        String line;
                        while ((line = reader.readLine()) != null) {
                            if (output.length() < 65536) output.append(line).append('\n');
                        }
                    }
                    code = process.waitFor();
                } catch (Exception e) {
                    output.append(String.valueOf(e.getMessage())).append('\n');
                    code = -1;
                }
                final String result = output.toString();
                final int exitCode = code;
                ui.post(() -> runJs("window.__nativeExec&&window.__nativeExec("
                        + JSONObject.quote(id) + "," + JSONObject.quote(result) + "," + exitCode + ")"));
            }, "droiddesk-shell").start();
        }
    }
}
