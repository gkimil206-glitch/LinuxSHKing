package com.linux.se;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

// Halaman untuk menjalankan script (.sh) seperti Termux: input interaktif + warna ANSI
public class ScriptActivity extends Activity {

    private static final int MAX_CHARS = 60000;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final SpannableStringBuilder sb = new SpannableStringBuilder();
    private final StringBuilder run = new StringBuilder();
    private Integer curColor = null;
    private String carry = "";

    private ScrollView sv;
    private TextView out;
    private EditText in;
    private Process proc;
    private OutputStream stdin;
    private volatile boolean running = false;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        getWindow().setStatusBarColor(Color.BLACK);
        final String path = getIntent().getStringExtra("path");
        final String dir = getIntent().getStringExtra("dir");
        final String name = getIntent().getStringExtra("name");

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor("#1A1A1A"));
        bar.setPadding(dp(10), dp(8), dp(10), dp(8));
        TextView title = new TextView(this);
        title.setText("sh  " + (name == null ? "" : name));
        title.setTextColor(Color.WHITE);
        title.setTypeface(Typeface.MONOSPACE);
        title.setTextSize(14f);
        bar.addView(title, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        TextView stop = keyBtn("STOP");
        stop.setOnClickListener(v -> stopProcess());
        bar.addView(stop);
        TextView close = keyBtn("TUTUP");
        close.setOnClickListener(v -> finish());
        bar.addView(close);
        root.addView(bar, match());

        sv = new ScrollView(this);
        out = new TextView(this);
        out.setTextColor(Color.WHITE);
        out.setTypeface(Typeface.MONOSPACE);
        out.setTextSize(12f);
        out.setPadding(dp(8), dp(8), dp(8), dp(8));
        out.setTextIsSelectable(true);
        sv.addView(out);
        root.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setBackgroundColor(Color.BLACK);
        row.setPadding(dp(8), dp(4), dp(8), dp(4));
        TextView prompt = new TextView(this);
        prompt.setText("> ");
        prompt.setTextColor(Color.WHITE);
        prompt.setTypeface(Typeface.MONOSPACE);
        row.addView(prompt);
        in = new EditText(this);
        in.setBackgroundColor(Color.TRANSPARENT);
        in.setTextColor(Color.WHITE);
        in.setTypeface(Typeface.MONOSPACE);
        in.setTextSize(12f);
        in.setSingleLine(true);
        in.setImeOptions(EditorInfo.IME_ACTION_SEND);
        in.setOnEditorActionListener((v, actionId, e) -> {
            if (actionId == EditorInfo.IME_ACTION_SEND || actionId == EditorInfo.IME_ACTION_DONE) {
                sendLine();
                return true;
            }
            return false;
        });
        in.setOnKeyListener((v, k, e) -> {
            if (k == KeyEvent.KEYCODE_ENTER && e.getAction() == KeyEvent.ACTION_DOWN) {
                sendLine();
                return true;
            }
            return false;
        });
        row.addView(in, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        TextView send = keyBtn("KIRIM");
        send.setOnClickListener(v -> sendLine());
        row.addView(send);
        root.addView(row, match());

        out.setOnClickListener(v -> {
            in.requestFocus();
            InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            if (imm != null) imm.showSoftInput(in, InputMethodManager.SHOW_FORCED);
        });

        setContentView(root);
        if (path == null || dir == null) {
            append("script: path tidak valid\n");
            return;
        }
        startProcess(path, dir);
    }

    @Override
    protected void onDestroy() {
        stopProcess();
        super.onDestroy();
    }

    private void startProcess(final String path, final String dir) {
        running = true;
        new Thread(() -> {
            try {
                ProcessBuilder pb = new ProcessBuilder("/system/bin/sh", path);
                pb.directory(new File(dir));
                pb.redirectErrorStream(true);
                pb.environment().put("HOME", dir);
                pb.environment().put("TERM", "xterm-256color");
                pb.environment().put("PATH", "/system/bin:/system/xbin:/vendor/bin");
                proc = pb.start();
                stdin = proc.getOutputStream();
                InputStream is = proc.getInputStream();
                byte[] buf = new byte[1024];
                int n;
                while ((n = is.read(buf)) != -1) {
                    final String chunk = new String(buf, 0, n, StandardCharsets.UTF_8);
                    ui.post(() -> append(chunk));
                }
                int code = proc.waitFor();
                ui.post(() -> append("\n[selesai, kode " + code + "]\n"));
            } catch (Exception e) {
                ui.post(() -> append("\nscript: gagal - " + e.getMessage() + "\n"));
            } finally {
                running = false;
            }
        }).start();
    }

    private void stopProcess() {
        Process p = proc;
        if (p != null) p.destroy();
        proc = null;
        running = false;
    }

    private void sendLine() {
        final String line = in.getText().toString();
        in.setText("");
        append(line + "\n");
        final OutputStream os = stdin;
        if (os == null || !running) {
            append("[script tidak berjalan]\n");
            return;
        }
        new Thread(() -> {
            try {
                os.write((line + "\n").getBytes(StandardCharsets.UTF_8));
                os.flush();
            } catch (IOException e) {
                ui.post(() -> append("[gagal kirim input]\n"));
            }
        }).start();
    }

    // ===== Render output + terjemahkan ANSI (warna, clear screen) =====
    private void append(String chunk) {
        String s = carry + chunk;
        carry = "";
        int i = 0;
        while (i < s.length()) {
            char c = s.charAt(i);
            if (c == '\u001b') {
                if (i + 1 >= s.length()) { carry = s.substring(i); break; }
                if (s.charAt(i + 1) == '[') {
                    int j = i + 2;
                    while (j < s.length() && !isFinal(s.charAt(j))) j++;
                    if (j >= s.length()) { carry = s.substring(i); break; }
                    flushRun();
                    handleCsi(s.substring(i + 2, j), s.charAt(j));
                    i = j + 1;
                } else {
                    i += 2;
                }
                continue;
            }
            if (c != '\r') run.append(c);
            i++;
        }
        flushRun();
        if (sb.length() > MAX_CHARS) sb.delete(0, sb.length() - MAX_CHARS);
        out.setText(sb);
        sv.post(() -> sv.fullScroll(View.FOCUS_DOWN));
    }

    private void flushRun() {
        if (run.length() == 0) return;
        int start = sb.length();
        sb.append(run);
        if (curColor != null) {
            sb.setSpan(new ForegroundColorSpan(curColor), start, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        run.setLength(0);
    }

    private boolean isFinal(char ch) {
        return ch >= 0x40 && ch <= 0x7E;
    }

    private void handleCsi(String params, char fin) {
        if (fin == 'm') {
            String[] codes = params.isEmpty() ? new String[]{"0"} : params.split(";");
            for (String c : codes) {
                int v;
                try { v = c.isEmpty() ? 0 : Integer.parseInt(c); } catch (NumberFormatException e) { continue; }
                if (v == 0 || v == 39) curColor = null;
                else if (v >= 30 && v <= 37) curColor = palette(v - 30);
                else if (v >= 90 && v <= 97) curColor = palette(v - 90);
            }
        } else if (fin == 'J' && (params.equals("2") || params.equals("3") || params.isEmpty())) {
            sb.clear();
        }
        // kode lain (H, K, dll) diabaikan
    }

    private int palette(int i) {
        switch (i) {
            case 1: return Color.parseColor("#FF5555");
            case 2: return Color.parseColor("#55FF55");
            case 3: return Color.parseColor("#FFFF55");
            case 4: return Color.parseColor("#5599FF");
            case 5: return Color.parseColor("#FF55FF");
            case 6: return Color.parseColor("#55FFFF");
            case 7: return Color.WHITE;
            default: return Color.parseColor("#CCCCCC");
        }
    }

    private TextView keyBtn(String text) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextColor(Color.WHITE);
        t.setTypeface(Typeface.MONOSPACE);
        t.setTextSize(12f);
        t.setPadding(dp(10), dp(6), dp(10), dp(6));
        t.setBackgroundColor(Color.parseColor("#2A2A2A"));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMargins(dp(3), 0, dp(3), 0);
        t.setLayoutParams(lp);
        return t;
    }

    private LinearLayout.LayoutParams match() {
        return new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
