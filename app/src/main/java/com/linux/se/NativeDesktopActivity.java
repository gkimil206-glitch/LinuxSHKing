package com.linux.se;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Desktop LinuxSHKing (gaya UserLand): latar abu-kebiruan, logo pinguin di tengah,
 * ikon di kiri atas (Terminal, Chrome, Files). Setiap aplikasi dibuka sebagai
 * jendela mengambang yang bisa digeser, diperkecil, dimaksimalkan, dan ditutup.
 */
public class NativeDesktopActivity extends Activity {

    static final int APP_TERMINAL = 1, APP_CHROME = 2, APP_FILES = 3;
    private static final String CHROME_URL = "https://www.google.com/";
    private static final int BG = Color.parseColor("#56707A");
    private static final int WIN_BG = Color.parseColor("#2B2B2B");
    private static final int BAR_BG = Color.parseColor("#3A3A3A");

    private FrameLayout root, windowLayer;
    private LinearLayout iconCol;
    private final List<AppWindow> windows = new ArrayList<>();
    private AppWindow focused;

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private File homeDir() {
        File h = new File(getFilesDir(), "home");
        if (!h.isDirectory()) h.mkdirs();
        return h;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        if (Build.VERSION.SDK_INT >= 28) {
            // isi layar ikut masuk ke area kamera, supaya tidak ada bar hitam yang terpotong
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(BG);

        ImageView logo = new ImageView(this);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        Bitmap bmp = loadAssetBitmap("img/penguin.png");
        if (bmp != null) logo.setImageBitmap(bmp);
        root.addView(logo, new FrameLayout.LayoutParams(dp(150), dp(150), Gravity.CENTER));

        iconCol = new LinearLayout(this);
        iconCol.setOrientation(LinearLayout.VERTICAL);
        iconCol.setGravity(Gravity.CENTER_HORIZONTAL);
        iconCol.setPadding(dp(12), dp(12), dp(12), dp(12));
        addIcon(R.drawable.ic_app_terminal, "Terminal", APP_TERMINAL);
        addIcon(R.drawable.ic_app_chrome, "Chrome", APP_CHROME);
        addIcon(R.drawable.ic_app_files, "Files", APP_FILES);
        root.addView(iconCol, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP | Gravity.START));

        windowLayer = new FrameLayout(this);
        root.addView(windowLayer, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // ikon dan jendela tidak tertutup kamera / poni
        root.setOnApplyWindowInsetsListener((v, ins) -> {
            int left = 0, top = 0;
            if (Build.VERSION.SDK_INT >= 28 && ins.getDisplayCutout() != null) {
                left = ins.getDisplayCutout().getSafeInsetLeft();
                top = ins.getDisplayCutout().getSafeInsetTop();
            }
            iconCol.setPadding(dp(12) + left, dp(12) + top, dp(12), dp(12));
            return ins;
        });

        setContentView(root);
    }

    // ===== ikon desktop =====

    private void addIcon(int iconRes, String label, int kind) {
        LinearLayout cell = new LinearLayout(this);
        cell.setOrientation(LinearLayout.VERTICAL);
        cell.setGravity(Gravity.CENTER_HORIZONTAL);
        cell.setPadding(dp(6), dp(6), dp(6), dp(6));
        cell.setClickable(true);
        cell.setOnClickListener(v -> openApp(kind));

        ImageView icon = new ImageView(this);
        icon.setImageResource(iconRes);
        cell.addView(icon, new LinearLayout.LayoutParams(dp(60), dp(60)));

        TextView text = new TextView(this);
        text.setText(label);
        text.setTextColor(Color.WHITE);
        text.setTextSize(12);
        text.setGravity(Gravity.CENTER);
        text.setShadowLayer(3, 0, 1, Color.BLACK);
        cell.addView(text, new LinearLayout.LayoutParams(dp(84), LinearLayout.LayoutParams.WRAP_CONTENT));

        iconCol.addView(cell, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
    }

    // ===== jendela mengambang =====

    private void openApp(int kind) {
        AppWindow w = null;
        for (AppWindow x : windows) if (x.kind == kind) w = x;
        if (w == null) {
            w = new AppWindow(kind);
            windows.add(w);
            windowLayer.addView(w.frame);
            w.place();
        }
        w.frame.setVisibility(View.VISIBLE);
        focus(w);
    }

    private void focus(AppWindow w) {
        focused = w;
        w.frame.bringToFront();
        w.frame.requestFocus();
        if (w.body instanceof TerminalPane) ((TerminalPane) w.body).focusInput();
    }

    private void close(AppWindow w) {
        w.destroy();
        windowLayer.removeView(w.frame);
        windows.remove(w);
        if (focused == w) focused = null;
    }

    private class AppWindow {
        final int kind;
        final FrameLayout frame = new FrameLayout(NativeDesktopActivity.this);
        final LinearLayout column = new LinearLayout(NativeDesktopActivity.this);
        final LinearLayout titleBar = new LinearLayout(NativeDesktopActivity.this);
        final TextView titleText = new TextView(NativeDesktopActivity.this);
        View body;
        boolean maximized;
        int restoreX, restoreY, restoreW, restoreH;

        AppWindow(int kind) {
            this.kind = kind;
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(WIN_BG);
            bg.setCornerRadius(dp(10));
            bg.setStroke(dp(1), Color.parseColor("#111111"));
            column.setBackground(bg);
            column.setOrientation(LinearLayout.VERTICAL);

            titleBar.setOrientation(LinearLayout.HORIZONTAL);
            titleBar.setGravity(Gravity.CENTER_VERTICAL);
            titleBar.setBackgroundColor(BAR_BG);
            titleBar.setPadding(dp(8), dp(4), dp(4), dp(4));
            titleText.setTextColor(Color.WHITE);
            titleText.setTextSize(13);
            titleText.setText(titleFor(kind));
            titleBar.addView(titleText, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
            titleBar.addView(button("–", v -> frame.setVisibility(View.GONE)));
            titleBar.addView(button("□", v -> toggleMax()));
            titleBar.addView(button("×", v -> close(this)));
            column.addView(titleBar, new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, dp(36)));

            body = makeBody(kind);
            column.addView(body, new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

            frame.addView(column, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

            // geser dari bilah judul
            titleBar.setOnTouchListener(new View.OnTouchListener() {
                float dx, dy; boolean moving;
                @Override public boolean onTouch(View v, MotionEvent e) {
                    if (maximized) return true;
                    switch (e.getActionMasked()) {
                        case MotionEvent.ACTION_DOWN:
                            dx = e.getRawX() - frame.getX(); dy = e.getRawY() - frame.getY(); moving = true;
                            focus(AppWindow.this);
                            return true;
                        case MotionEvent.ACTION_MOVE:
                            if (moving) { frame.setX(clampX(e.getRawX() - dx)); frame.setY(clampY(e.getRawY() - dy)); }
                            return true;
                        case MotionEvent.ACTION_UP:
                        case MotionEvent.ACTION_CANCEL:
                            moving = false; return true;
                    }
                    return false;
                }
            });
            frame.setOnClickListener(v -> focus(AppWindow.this));
        }

        void place() {
            DisplayMetrics dm = getResources().getDisplayMetrics();
            int w = Math.min(dp(560), (int) (dm.widthPixels * 0.78f));
            int h = Math.min(dp(400), (int) (dm.heightPixels * 0.72f));
            restoreW = w; restoreH = h;
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(w, h);
            frame.setLayoutParams(lp);
            int offset = (windows.size() % 5) * dp(28);
            restoreX = dp(120) + offset;
            restoreY = dp(40) + offset;
            frame.setX(restoreX);
            frame.setY(restoreY);
        }

        void toggleMax() {
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) frame.getLayoutParams();
            if (maximized) {
                lp.width = restoreW; lp.height = restoreH;
                frame.setX(restoreX); frame.setY(restoreY);
                maximized = false;
            } else {
                restoreX = (int) frame.getX(); restoreY = (int) frame.getY();
                lp.width = FrameLayout.LayoutParams.MATCH_PARENT; lp.height = FrameLayout.LayoutParams.MATCH_PARENT;
                frame.setX(0); frame.setY(0);
                maximized = true;
            }
            frame.setLayoutParams(lp);
        }

        float clampX(float x) { return Math.max(0, Math.min(x, windowLayer.getWidth() - frame.getWidth())); }
        float clampY(float y) { return Math.max(0, Math.min(y, windowLayer.getHeight() - dp(36))); }

        void destroy() {
            if (body instanceof TerminalPane) ((TerminalPane) body).stop();
            if (body instanceof BrowserPane) ((BrowserPane) body).destroy();
        }

        private TextView button(String label, View.OnClickListener l) {
            TextView b = new TextView(NativeDesktopActivity.this);
            b.setText(label);
            b.setTextColor(Color.WHITE);
            b.setTextSize(16);
            b.setGravity(Gravity.CENTER);
            b.setPadding(dp(10), 0, dp(10), 0);
            b.setClickable(true);
            b.setOnClickListener(l);
            return b;
        }
    }

    private static String titleFor(int kind) {
        switch (kind) {
            case APP_TERMINAL: return "Terminal";
            case APP_CHROME: return "Chrome";
            default: return "Files";
        }
    }

    private View makeBody(int kind) {
        switch (kind) {
            case APP_TERMINAL: return new TerminalPane(this);
            case APP_CHROME: return new BrowserPane(this);
            default: return new FilesPane(this);
        }
    }

    // ===== Terminal (di dalam jendela): perintah dijalankan lewat sh =====

    private class TerminalPane extends LinearLayout {
        private final TextView out;
        private final EditText in;
        private final ScrollView scroll;
        private File cwd;
        private volatile Process running;
        private final Handler ui = new Handler(Looper.getMainLooper());

        TerminalPane(NativeDesktopActivity ctx) {
            super(ctx);
            setOrientation(VERTICAL);
            setBackgroundColor(Color.parseColor("#2E3436"));
            cwd = homeDir();

            out = new TextView(ctx);
            out.setTextColor(Color.parseColor("#EEEEEE"));
            out.setTypeface(android.graphics.Typeface.MONOSPACE);
            out.setTextSize(12);
            out.setPadding(dp(8), dp(6), dp(8), dp(6));
            scroll = new ScrollView(ctx);
            scroll.addView(out);
            addView(scroll, new LayoutParams(LayoutParams.MATCH_PARENT, 0, 1f));

            in = new EditText(ctx);
            in.setSingleLine(true);
            in.setTextColor(Color.WHITE);
            in.setHintTextColor(Color.GRAY);
            in.setHint("perintah...");
            in.setTypeface(android.graphics.Typeface.MONOSPACE);
            in.setTextSize(13);
            in.setBackgroundColor(Color.TRANSPARENT);
            in.setImeOptions(EditorInfo.IME_ACTION_NONE | EditorInfo.IME_FLAG_NO_ENTER_ACTION);
            in.setOnKeyListener((v, code, e) -> {
                if (code == KeyEvent.KEYCODE_ENTER && e.getAction() == KeyEvent.ACTION_DOWN) {
                    String cmd = in.getText().toString();
                    in.setText("");
                    run(cmd);
                    focusInput();
                    return true;
                }
                return false;
            });
            LinearLayout row = new LinearLayout(ctx);
            row.setOrientation(HORIZONTAL);
            row.setPadding(dp(8), 0, dp(8), dp(4));
            row.addView(in, new LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f));
            addView(row, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));

            print("LinuxSHKing terminal. Ketik perintah lalu Enter.\n");
            print(prompt());
        }

        String prompt() {
            String home = homeDir().getPath();
            String cur = cwd.getPath();
            String dir = cur.equals(home) ? "~" : cur.startsWith(home + "/") ? "~" + cur.substring(home.length()) : cur;
            return dir + " $ ";
        }

        void focusInput() {
            in.requestFocus();
            ui.post(() -> {
                InputMethodManager imm = (InputMethodManager) getContext().getSystemService(INPUT_METHOD_SERVICE);
                if (imm != null) imm.showSoftInput(in, 0);
            });
        }

        void print(String s) {
            out.append(s);
            scroll.post(() -> scroll.fullScroll(View.FOCUS_DOWN));
        }

        void run(String cmd) {
            String c = cmd.trim();
            print(c + "\n");
            if (c.isEmpty()) { print(prompt()); return; }
            if (c.equals("clear")) { out.setText(""); print(prompt()); return; }
            if (c.equals("cd") || c.startsWith("cd ")) {
                String arg = c.length() > 2 ? c.substring(2).trim() : "";
                File target = arg.isEmpty() || arg.equals("~") ? homeDir() : new File(arg.startsWith("/") ? arg : new File(cwd, arg).getPath());
                try { target = target.getCanonicalFile(); } catch (IOException ignored) { }
                if (target.isDirectory()) cwd = target;
                else print("cd: " + arg + ": Tidak ada folder\n");
                print(prompt());
                return;
            }
            if (running != null) { print("(masih berjalan)\n"); return; }
            final String command = c;
            new Thread(() -> {
                try {
                    ProcessBuilder pb = new ProcessBuilder("/system/bin/sh", "-c", command);
                    pb.directory(cwd);
                    pb.redirectErrorStream(true);
                    pb.environment().put("HOME", homeDir().getPath());
                    pb.environment().put("PATH", new File(getFilesDir(), "usr/bin").getPath() + ":/system/bin:/system/xbin");
                    running = pb.start();
                    try (InputStream is = running.getInputStream()) {
                        byte[] buf = new byte[1024];
                        int n;
                        while ((n = is.read(buf)) > 0) {
                            final String chunk = new String(buf, 0, n, "UTF-8");
                            ui.post(() -> print(chunk));
                        }
                    }
                    running.waitFor();
                } catch (Throwable t) {
                    final String m = String.valueOf(t.getMessage());
                    ui.post(() -> print("error: " + m + "\n"));
                } finally {
                    running = null;
                    ui.post(() -> print(prompt()));
                }
            }, "desktop-term").start();
        }

        void stop() {
            Process p = running;
            if (p != null) p.destroy();
        }
    }

    // ===== Chrome (di dalam jendela) =====

    private class BrowserPane extends LinearLayout {
        private final WebView web;
        private final EditText addr;

        BrowserPane(NativeDesktopActivity ctx) {
            super(ctx);
            setOrientation(VERTICAL);
            LinearLayout nav = new LinearLayout(ctx);
            nav.setOrientation(HORIZONTAL);
            nav.setBackgroundColor(BAR_BG);
            nav.setPadding(dp(4), dp(4), dp(4), dp(4));
            nav.setGravity(Gravity.CENTER_VERTICAL);
            TextView back = navButton("←"), fwd = navButton("→"), reload = navButton("⟳");
            addr = new EditText(ctx);
            addr.setSingleLine(true);
            addr.setTextColor(Color.WHITE);
            addr.setHintTextColor(Color.GRAY);
            addr.setTextSize(13);
            addr.setBackgroundColor(Color.parseColor("#262626"));
            addr.setPadding(dp(8), dp(4), dp(8), dp(4));
            addr.setImeOptions(EditorInfo.IME_ACTION_GO);
            nav.addView(back); nav.addView(fwd); nav.addView(reload);
            nav.addView(addr, new LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f));
            addView(nav, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));

            web = new WebView(ctx);
            web.getSettings().setJavaScriptEnabled(true);
            web.getSettings().setDomStorageEnabled(true);
            web.setWebViewClient(new WebViewClient() {
                @Override public void onPageFinished(WebView v, String url) { addr.setText(url); }
            });
            addView(web, new LayoutParams(LayoutParams.MATCH_PARENT, 0, 1f));

            back.setOnClickListener(v -> { if (web.canGoBack()) web.goBack(); });
            fwd.setOnClickListener(v -> { if (web.canGoForward()) web.goForward(); });
            reload.setOnClickListener(v -> web.reload());
            addr.setOnEditorActionListener((v, id, e) -> { load(addr.getText().toString()); return true; });
            web.loadUrl(CHROME_URL);
        }

        void load(String raw) {
            String u = raw.trim();
            if (u.isEmpty()) return;
            if (!u.startsWith("http://") && !u.startsWith("https://")) u = "https://" + u;
            web.loadUrl(u);
        }

        void destroy() {
            web.stopLoading();
            web.destroy();
        }

        private TextView navButton(String label) {
            TextView b = new TextView(getContext());
            b.setText(label);
            b.setTextColor(Color.WHITE);
            b.setTextSize(16);
            b.setGravity(Gravity.CENTER);
            b.setPadding(dp(8), 0, dp(8), 0);
            b.setClickable(true);
            return b;
        }
    }

    // ===== Files (di dalam jendela): folder home =====

    private class FilesPane extends LinearLayout {
        private final TextView path;
        private final LinearLayout list;
        private File cur;

        FilesPane(NativeDesktopActivity ctx) {
            super(ctx);
            setOrientation(VERTICAL);
            setBackgroundColor(Color.parseColor("#262626"));
            path = new TextView(ctx);
            path.setTextColor(Color.parseColor("#CCCCCC"));
            path.setTextSize(12);
            path.setPadding(dp(10), dp(6), dp(10), dp(6));
            path.setBackgroundColor(BAR_BG);
            addView(path, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
            list = new LinearLayout(ctx);
            list.setOrientation(VERTICAL);
            ScrollView sv = new ScrollView(ctx);
            sv.addView(list);
            addView(sv, new LayoutParams(LayoutParams.MATCH_PARENT, 0, 1f));
            cur = homeDir();
            refresh();
        }

        void refresh() {
            list.removeAllViews();
            path.setText(cur.getPath());
            File home = homeDir();
            if (!cur.equals(home)) {
                addRow("⬆  ..", true, () -> { cur = cur.getParentFile(); refresh(); });
            }
            File[] kids = cur.listFiles();
            if (kids == null) return;
            List<File> sorted = new ArrayList<>(Arrays.asList(kids));
            sorted.sort((a, b) -> {
                if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
                return a.getName().compareToIgnoreCase(b.getName());
            });
            for (File f : sorted) {
                if (f.getName().startsWith(".")) continue;
                final File target = f;
                addRow((f.isDirectory() ? "📁  " : "📄  ") + f.getName(), f.isDirectory(), () -> {
                    if (target.isDirectory()) { cur = target; refresh(); }
                });
            }
        }

        private void addRow(String label, boolean clickable, Runnable onClick) {
            TextView t = new TextView(getContext());
            t.setText(label);
            t.setTextColor(Color.WHITE);
            t.setTextSize(14);
            t.setPadding(dp(12), dp(10), dp(12), dp(10));
            t.setClickable(clickable);
            if (clickable) t.setOnClickListener(v -> onClick.run());
            list.addView(t, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
        }
    }

    private Bitmap loadAssetBitmap(String path) {
        try (InputStream in = getAssets().open(path)) {
            return BitmapFactory.decodeStream(in);
        } catch (IOException e) {
            return null;
        }
    }

    @Override
    public void onBackPressed() {
        if (focused != null && focused.frame.getVisibility() == View.VISIBLE) {
            close(focused);
            return;
        }
        super.onBackPressed();
    }
}
