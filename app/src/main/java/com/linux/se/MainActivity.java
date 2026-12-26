package com.linux.se;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import android.net.Uri;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.WindowManager;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.Reader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {

    private static final String USER = "root";
    private static final String HOST = "localhost";
    private static final String SHELL = "/system/bin/sh";
    private static final int MAX_OUTPUT_CHARS = 60000;
    private static final int DEFAULT_PORT = 8080;
    private static final String GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
    private static final String DEFAULT_MODEL = "auto";

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final StringBuilder outBuf = new StringBuilder();
    private final List<String> history = new ArrayList<>();
    private int historyIndex = 0;

    private ScrollView scrollView;
    private TextView outputView;
    private TextView logoView;
    private float fontSize = 12f;
    private View mainRoot;
    private boolean editorOpen = false;
    private boolean fromEmu = false;
    private TextView exitEmuBtn;
    private String editorName = "";
    private TextView promptView;
    private EditText input;

    private File homeDir;
    private File cwd;
    private File usrBin;
    private ManehHost maneh;
    private static final int REQ_STORAGE = 43;
    private boolean storageWaiting = false;

    private boolean busy = false;
    private volatile boolean termActive = false;
    private int runCounter = 0;
    private volatile Process runningProcess;

    private volatile boolean serving = false;
    private ServerSocket serverSocket;
    private int servePort;
    
    private boolean pythonReady = false;
    private volatile String serveDefault = null;
    private TextView statusView;
    private int spinIdx = 0;
    private static final String[] SPIN = {"|", "/", "-", "\\"};

    private final Runnable spinTick = new Runnable() {
        @Override
        public void run() {
            if (statusView != null) {
                if (busy) {
                    statusView.setVisibility(View.VISIBLE);
                    statusView.setText("[" + SPIN[spinIdx++ % SPIN.length] + "] " + t("working"));
                } else {
                    statusView.setVisibility(View.GONE);
                }
            }
            ui.postDelayed(this, 150);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        initPython();

        homeDir = new File(getFilesDir(), "home");
        usrBin = new File(getFilesDir(), "usr/bin");
        homeDir.mkdirs();
        usrBin.mkdirs();
        try {
            homeDir = homeDir.getCanonicalFile();
        } catch (IOException ignored) {
        }
        cwd = homeDir;
        // pulihkan folder terakhir (tidak reset ke ~); /sdcard hanya bila izin sudah aktif
        String savedCwd = prefs().getString("cwd", null);
        if (savedCwd != null) {
            File sc = new File(savedCwd);
            if (sc.isDirectory() && (!isShared(sc) || storageOk())) cwd = sc;
        }
        maneh = new ManehHost(homeDir, usrBin);
        // server & ekstrak ZIP di thread terpisah; kegagalannya tidak boleh menjatuhkan aplikasi
        new Thread(() -> {
            try {
                maneh.start();
            } catch (Throwable t) {
                android.util.Log.e("LinuxSHKing", "maneh gagal dijalankan", t);
            }
        }, "maneh-init").start();
        loadHistory();
        restoreScreen();
        createWelcomePage();

        fromEmu = getIntent().getBooleanExtra("fromEmu", false);
        buildUi();
        ui.post(spinTick);
        SessionNotifier.requestPermission(this);
        SessionNotifier.show(this);
        if (outBuf.length() == 0) appendOutput(welcomeText());
        updatePrompt();
        // setelah UI dibuat (input baru ada setelah buildUi)
        input.postDelayed(new Runnable() { @Override public void run() {
            if (!storageOk()) {
                appendOutput("Akses penyimpanan belum aktif. Berikan dulu agar bisa cd, ls, dan cp ke /sdcard.\n");
                requestStorage();
            }
        } }, 700);

        input.postDelayed(new Runnable() {
            @Override
            public void run() {
                input.requestFocus();
                showKeyboard();
            }
        }, 400);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (maneh != null) maneh.stop();
        if (termActive) Pty.stop();
        SessionNotifier.cancel(this);
        stopServer();
        Process p = runningProcess;
        if (p != null) p.destroy();
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);

        scrollView = new ZoomScrollView(this);
        scrollView.setBackgroundColor(Color.BLACK);
        scrollView.setFillViewport(true);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setBackgroundColor(Color.BLACK);
        content.setPadding(dp(8), dp(8), dp(8), dp(8));

        View.OnClickListener openKeyboard = v -> {
            input.requestFocus();
            showKeyboard();
        };
        content.setOnClickListener(openKeyboard);
        scrollView.setOnClickListener(openKeyboard);

        logoView = new TextView(this);
        logoView.setTextColor(Color.parseColor("#FF3B30"));
        logoView.setTypeface(Typeface.MONOSPACE);
        logoView.setTextSize(fontSize);
        logoView.setText(asciiArt());
        logoView.setTextIsSelectable(true);
        logoView.setOnClickListener(openKeyboard);
        content.addView(logoView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        outputView = new TextView(this);
        outputView.setTextColor(Color.WHITE);
        outputView.setTypeface(Typeface.MONOSPACE);
        outputView.setTextSize(fontSize);
        outputView.setTextIsSelectable(true);
        outputView.setOnClickListener(openKeyboard);
        outputView.setText(outBuf.toString());
        content.addView(outputView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setBackgroundColor(Color.BLACK);

        promptView = new TextView(this);
        promptView.setTextColor(Color.WHITE);
        promptView.setTypeface(Typeface.MONOSPACE);
        promptView.setTextSize(fontSize);
        promptView.setSingleLine(true);
        row.addView(promptView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        input = new EditText(this);
        input.setBackgroundColor(Color.TRANSPARENT);
        input.setTextColor(Color.WHITE);
        input.setHighlightColor(Color.parseColor("#55FFFFFF"));
        input.setTypeface(Typeface.MONOSPACE);
        input.setTextSize(fontSize);
        input.setSingleLine(true);
        input.setPadding(0, 0, 0, 0);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        // tombol Enter (↵) seperti Termux, bukan OK; Enter dikirim sebagai KEYCODE_ENTER
        input.setImeOptions(EditorInfo.IME_ACTION_NONE | EditorInfo.IME_FLAG_NO_ENTER_ACTION | EditorInfo.IME_FLAG_NO_EXTRACT_UI);

        LinearLayout.LayoutParams inputLp = new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        inputLp.leftMargin = dp(4);
        row.addView(input, inputLp);

        input.setOnKeyListener((v, keyCode, event) -> {
            if (keyCode == KeyEvent.KEYCODE_ENTER && event.getAction() == KeyEvent.ACTION_DOWN) {
                onEnter();
                return true;
            }
            return false;
        });
        input.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_DONE) {
                onEnter();
                return true;
            }
            return false;
        });

        content.addView(row, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        scrollView.addView(content, new ScrollView.LayoutParams(
                ScrollView.LayoutParams.MATCH_PARENT, ScrollView.LayoutParams.WRAP_CONTENT));

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        header.setBackgroundColor(Color.BLACK);
        header.setPadding(dp(8), dp(6), dp(8), 0);
        exitEmuBtn = makeBarKey("KELUAR");
        exitEmuBtn.setVisibility(fromEmu ? View.VISIBLE : View.GONE);
        exitEmuBtn.setOnClickListener(v -> finish());
        header.addView(exitEmuBtn, 0);
        header.setVisibility(fromEmu ? View.VISIBLE : View.GONE);
        root.addView(header, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        root.addView(scrollView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        statusView = new TextView(this);
        statusView.setTextColor(Color.parseColor("#AAAAAA"));
        statusView.setTypeface(Typeface.MONOSPACE);
        statusView.setTextSize(12f);
        statusView.setBackgroundColor(Color.BLACK);
        statusView.setPadding(dp(10), dp(4), dp(10), dp(4));
        statusView.setVisibility(View.GONE);
        root.addView(statusView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        root.addView(buildExtraKeys(), new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        mainRoot = root;
        setContentView(root);
        updatePrompt();
    }

    private View buildExtraKeys() {
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setBackgroundColor(Color.parseColor("#1A1A1A"));
        hs.setHorizontalScrollBarEnabled(false);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setPadding(dp(4), dp(4), dp(4), dp(4));

        String[][] keys = {
                {"ESC", "esc"}, {"TAB", "tab"}, {"^C", "ctrlc"},
                {"HOME", "home"}, {"END", "end"},
                {"\u2191", "up"}, {"\u2193", "down"}, {"\u2190", "left"}, {"\u2192", "right"},
                {"PGUP", "pgup"}, {"PGDN", "pgdn"},
                {"/", "/"}, {"-", "-"}, {"~", "~"}, {"|", "|"}, {"$", "$"}
        };
        for (String[] key : keys) {
            final String k = key[1];
            TextView t = new TextView(this);
            t.setText(key[0]);
            t.setTextColor(Color.WHITE);
            t.setTypeface(Typeface.MONOSPACE);
            t.setTextSize(13f);
            t.setGravity(Gravity.CENTER);
            t.setPadding(dp(12), dp(10), dp(12), dp(10));
            t.setBackgroundColor(Color.parseColor("#2A2A2A"));
            t.setFocusable(false);
            t.setOnClickListener(v -> onExtraKey(k));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.setMargins(dp(2), 0, dp(2), 0);
            bar.addView(t, lp);
        }
        hs.addView(bar);
        return hs;
    }

    private void onExtraKey(String k) {
        switch (k) {
            case "esc":
                input.setText("");
                break;
            case "tab":
                completeInput();
                break;
            case "ctrlc":
                ctrlC();
                break;
            case "home":
                input.setSelection(0);
                break;
            case "end":
                input.setSelection(input.length());
                break;
            case "left":
                moveCursor(-1);
                break;
            case "right":
                moveCursor(1);
                break;
            case "up":
                historyUp();
                break;
            case "down":
                historyDown();
                break;
            case "pgup":
                scrollView.pageScroll(View.FOCUS_UP);
                break;
            case "pgdn":
                scrollView.pageScroll(View.FOCUS_DOWN);
                break;
            default:
                insertAtCursor(k);
                break;
        }
    }

    // ===== Tab: lengkapi nama perintah, berkas, atau folder (seperti Termux) =====
    private void completeInput() {
        String text = input.getText().toString();
        int cursor = input.getSelectionStart();
        if (cursor < 0 || cursor > text.length()) cursor = text.length();
        String before = text.substring(0, cursor);
        String after = text.substring(cursor);
        int sp = before.lastIndexOf(' ');
        String token = before.substring(sp + 1);
        boolean firstWord = sp < 0;

        List<String> matches = new ArrayList<>();
        String dirPart = "";
        String prefix = token;
        if (firstWord) {
            for (String[] row : HELP_ID) {
                String name = row[0].split(" ")[0];
                if (name.startsWith(token) && !matches.contains(name)) matches.add(name);
            }
        } else {
            int slash = token.lastIndexOf('/');
            dirPart = slash >= 0 ? token.substring(0, slash + 1) : "";
            prefix = slash >= 0 ? token.substring(slash + 1) : token;
            File dir = dirPart.isEmpty() ? cwd : resolve(dirPart);
            File[] kids = dir == null ? null : dir.listFiles();
            if (kids != null) {
                for (File k : kids) {
                    String n = k.getName();
                    if (n.startsWith(".") && !prefix.startsWith(".")) continue;
                    if (n.startsWith(prefix)) matches.add(n + (k.isDirectory() ? "/" : ""));
                }
            }
        }
        if (matches.isEmpty()) return;
        java.util.Collections.sort(matches);

        String replacement;
        if (matches.size() == 1) {
            String m = matches.get(0);
            replacement = m + (m.endsWith("/") ? "" : " ");
        } else {
            replacement = commonPrefix(matches);
            StringBuilder sb = new StringBuilder();
            for (String m : matches) sb.append(m).append("  ");
            appendOutput(sb.toString().trim() + "\n");
        }
        String head = before.substring(0, before.length() - token.length());
        String newBefore = head + dirPart + replacement;
        input.setText(newBefore + after);
        input.setSelection(newBefore.length());
    }

    private static String commonPrefix(List<String> list) {
        String pre = list.get(0);
        for (String s : list) {
            while (!s.startsWith(pre)) pre = pre.substring(0, pre.length() - 1);
        }
        return pre;
    }

    private void insertAtCursor(String s) {
        int st = input.getSelectionStart();
        if (st < 0) st = input.length();
        input.getText().insert(st, s);
    }

    private void moveCursor(int d) {
        int p = input.getSelectionStart() + d;
        p = Math.max(0, Math.min(input.length(), p));
        input.setSelection(p);
    }

    private void historyUp() {
        if (history.isEmpty()) return;
        if (historyIndex > 0) historyIndex--;
        setInput(history.get(historyIndex));
    }

    private void historyDown() {
        if (history.isEmpty()) return;
        if (historyIndex < history.size() - 1) {
            historyIndex++;
            setInput(history.get(historyIndex));
        } else {
            historyIndex = history.size();
            setInput("");
        }
    }

    private void ctrlC() {
        if (termActive) {
            Pty.write("\u0003");
            input.setText("");
            return;
        }
        Process p = runningProcess;
        if (p != null) p.destroy();
        busy = false;
        runningProcess = null;
        input.setText("");
        appendOutput("^C\n");
    }

    private void changeFont(float factor) {
        fontSize = Math.max(6f, Math.min(40f, fontSize * factor));
        if (logoView != null) logoView.setTextSize(fontSize);
        if (outputView != null) outputView.setTextSize(fontSize);
        if (promptView != null) promptView.setTextSize(fontSize);
        if (input != null) input.setTextSize(fontSize);
    }

    // ScrollView yang bisa di-zoom dengan dua jari (pinch)
    private class ZoomScrollView extends ScrollView {
        private final ScaleGestureDetector detector;

        ZoomScrollView(Context c) {
            super(c);
            detector = new ScaleGestureDetector(c,
                    new ScaleGestureDetector.SimpleOnScaleGestureListener() {
                        @Override
                        public boolean onScale(ScaleGestureDetector d) {
                            changeFont(d.getScaleFactor());
                            return true;
                        }
                    });
        }

        @Override
        public boolean dispatchTouchEvent(MotionEvent ev) {
            detector.onTouchEvent(ev);
            if (detector.isInProgress()) return true;
            return super.dispatchTouchEvent(ev);
        }
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void showKeyboard() {
        InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null) {
            imm.showSoftInput(input, InputMethodManager.SHOW_FORCED);
        }
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, 1, 0, "Buka Keyboard");
        menu.add(0, 2, 1, "Bersihkan Layar");
        menu.add(0, 3, 2, "Salin Semua");
        menu.add(0, 4, 3, "Tempel");
        menu.add(0, 5, 4, "Settings");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        switch (item.getItemId()) {
            case 1:
                input.requestFocus();
                showKeyboard();
                return true;
            case 2:
                clearScreen();
                return true;
            case 3:
                copyAll();
                return true;
            case 4:
                pasteClipboard();
                return true;
            case 5:
                startActivity(new Intent(MainActivity.this, SettingsActivity.class));
                return true;
            default:
                return super.onOptionsItemSelected(item);
        }
    }

    private static final String DEFAULT_LOGO =
            "        .--.\n"
          + "       |o_o |       _     ___ _   _ _   ___  __\n"
          + "       |:_/ |      | |   |_ _| \\ | | | | \\ \\/ /\n"
          + "      //   \\ \\     | |    | ||  \\| | | | |\\  /\n"
          + "     (|     | )    | |___ | || |\\  | |_| |/  \\\n"
          + "    /'\\_   _/`\\    |_____|___|_| \\_|\\___//_/\\_\\\n"
          + "    \\___)=(___/\n"
          + "\n"
          + "   LinuxSHKing - Linux di Android\n"
          + "   Ketik 'help' untuk daftar perintah.\n";

    private File logoFile() {
        return new File(homeDir, "logo.txt");
    }

    // Logo: pakai ~/logo.txt jika ada (buatan sendiri), jika tidak pakai logo default.
    // Setiap baris dipusatkan terhadap lebarnya sendiri agar bentuknya simetris.
    private String asciiArt() {
        String raw = DEFAULT_LOGO;
        File f = logoFile();
        if (homeDir != null && f.isFile()) {
            try (InputStream in = new FileInputStream(f)) {
                String custom = new String(readAll(in), StandardCharsets.UTF_8);
                if (!custom.trim().isEmpty()) raw = custom;
            } catch (IOException ignored) {
            }
        }
        return normalizeLogo(raw);
    }

    private String normalizeLogo(String raw) {
        return LogoFormat.format(raw);
    }

    private void logoCommand(String[] args) {
        String sub = args.length == 0 ? "" : args[0];
        switch (sub) {
            case "":
                appendOutput("logo: " + (logoFile().isFile() ? "custom (~/logo.txt)" : "default") + "\n"
                        + "Ubah: nano ~/logo.txt  lalu ketik: logo reload\n"
                        + "Kembali ke default: logo reset\n");
                break;
            case "reload":
                if (!logoFile().isFile()) {
                    appendOutput("logo: ~/logo.txt belum ada. Buat dulu: nano ~/logo.txt\n");
                    break;
                }
                logoView.setVisibility(View.VISIBLE);
                logoView.setText(asciiArt());
                appendOutput("logo: diperbarui dari ~/logo.txt\n");
                break;
            case "reset":
                if (logoFile().isFile()) logoFile().delete();
                logoView.setVisibility(View.VISIBLE);
                logoView.setText(asciiArt());
                appendOutput("logo: kembali ke default\n");
                break;
            default:
                appendOutput("penggunaan: logo | logo reload | logo reset\n");
                break;
        }
    }

    private String welcomeText() {
        return ""
                + t("copyright") + "\n\n"
                + t("hint") + "\n\n";
    }

    /** Yang penting saja (seperti Termux). "help all" menampilkan semua perintah. */
    private static final java.util.Set<String> HELP_ESSENTIAL = new java.util.HashSet<>(java.util.Arrays.asList(
            "shell", "linux setup", "linux <perintah>", "pkg list", "izin", "help", "clear", "pwd",
            "cd [folder]", "ls [folder]", "cp <sumber> <tujuan>", "mv <sumber> <tujuan>", "rm",
            "touch <file>", "cat, mkdir, rm", "nano <file>", "py <file.py>", "ask <pertanyaan>",
            "apikey <key>", "wget <url> [nama]", "exit"));

    private void printHelp(String[] args) {
        String[][] rows;
        String l = lang();
        if (l.equals("fr")) {
            rows = HELP_FR;
        } else if (l.equals("en")) {
            rows = HELP_EN;
        } else {
            rows = HELP_ID;
        }
        boolean all = args != null && args.length > 0 && args[0].equalsIgnoreCase("all");
        StringBuilder sb = new StringBuilder(t("help_header") + "\n");
        // pilihan berdasarkan posisi baris: ketiga tabel bahasa punya urutan yang sama
        for (int i = 0; i < rows.length; i++) {
            if (!all && !HELP_ESSENTIAL.contains(HELP_ID[i][0])) continue;
            sb.append("  ").append(rows[i][0]).append("\n");
        }
        if (all) {
            sb.append("\n");
        } else {
            sb.append(l.equals("en") ? "\nType `help all` for the full list.\n"
                    : l.equals("fr") ? "\nTapez `help all` pour la liste complète.\n"
                    : "\nKetik `help all` untuk daftar lengkap.\n");
        }
        appendOutput(sb.toString());
    }

    private static final String[][] HELP_ID = {
        {"shell", "shell interaktif (PTY), ketik exit untuk keluar"},
        {"linux", "shell Linux interaktif di proot (tanpa argumen)"},
        {"bootstrap status", "cek bootstrap gaya Termux (install / download)"},
        {"xn status", "lib tambahan: bootxn, adbxn, windxn"},
        {"xc add <a> <b>", "jumlah dua angka lewat C native (JNI)"},
        {"linux setup", "pasang rootfs Linux dari ~/linux-rootfs.tar.gz"},
        {"linux <perintah>", "jalankan perintah di Linux sungguhan (proot)"},
        {"pkg list", "daftar perintah yang tersedia (pkg search / install)"},
        {"rm", "hapus file, atau folder dengan rm -r"},
        {"izin", "minta akses penyimpanan (wajib sebelum cd/cp ke /sdcard)"},
        {"help", "tampilkan bantuan ini"},
        {"clear", "bersihkan layar terminal"},
        {"pwd", "tampilkan direktori saat ini"},
        {"cd [folder]", "pindah direktori (cd ~ = home)"},
        {"ls [folder]", "daftar file di folder project (folder aktif)"},
        {"cp <sumber> <tujuan>", "salin file/folder (contoh: cp /sdcard/a.txt ~/a.txt)"},
        {"mv <sumber> <tujuan>", "pindah/ganti nama file atau folder"},
        {"touch <file>", "buat file kosong atau perbarui waktunya"},
        {"echo <teks> [> file]", "tampilkan teks atau tulis ke file"},
        {"head / tail [-n N] <file>", "tampilkan awal / akhir file"},
        {"grep [-i] [-v] <pola> <file>", "cari baris yang cocok"},
        {"wc [-l] <file>", "hitung baris, kata, dan byte"},
        {"find [folder] [-name pola]", "cari file/folder"},
        {"unzip <file.zip> [-d folder]", "ekstrak file zip"},
        {"tar -czf <arsip.tar.gz> <file>", "buat arsip tar.gz"},
        {"tar -xzf <arsip> [-C folder]", "ekstrak arsip tar / tar.gz"},
        {"gzip <file>", "kompres file ke .gz"},
        {"gunzip <file.gz>", "dekompres file .gz"},
        {"cat, mkdir, rm", "perintah shell Android"},
        {"py <file.py>", "jalankan file Python"},
        {"serve [file.html]", "jalankan server di http://localhost:8080 (file.html jadi halaman utama)"},
        {"serve stop", "hentikan server"},
        {"apikey <key>", "simpan API key Gemini (apikey = lihat status)"},
        {"model [nama]", "lihat/ganti model Gemini (contoh: model gemini-2.5-flash)"},
        {"models", "daftar model Gemini yang tersedia"},
        {"ask <pertanyaan>", "tanya AI Gemini"},
        {"nano <file>", "edit file di dalam aplikasi (SIMPAN / KELUAR)"},
        {"logo [reload|reset]", "ganti ASCII logo lewat ~/logo.txt"},
        {"bahasa <id|en|fr>", "ganti bahasa (Indonesia / English / Fran\u00e7ais)"},
        {"linuxemu", "buka desktop LinuxEmu"},
        {"settings", "buka pengaturan (bahasa, notifikasi, tentang)"},
        {"bash <file.sh>", "jalankan script shell (pakai sh Android)"},
        {"history [-c]", "lihat / hapus riwayat perintah (tersimpan permanen)"},
        {"wget <url> [nama]", "unduh file ke /sdcard/Download (dengan progres)"},
        {"curl <url>", "ambil isi halaman/URL dan tampilkan"},
        {"whoami", "tampilkan nama user"},
        {"uname", "tampilkan info sistem"},
        {"date", "tampilkan tanggal dan jam"},
        {"exit", "keluar dari aplikasi"}
    };

    private static final String[][] HELP_EN = {
        {"shell", "interactive shell (PTY), type exit to quit"},
        {"linux", "interactive Linux shell in proot (no argument)"},
        {"bootstrap status", "check the Termux-style bootstrap (install / download)"},
        {"xn status", "extra libs: bootxn, adbxn, windxn"},
        {"xc add <a> <b>", "add two numbers through native C (JNI)"},
        {"linux setup", "install the Linux rootfs from ~/linux-rootfs.tar.gz"},
        {"linux <command>", "run a command in real Linux (proot)"},
        {"pkg list", "list available commands (pkg search / install)"},
        {"rm", "delete a file, or a folder with rm -r"},
        {"izin", "request storage access (required before cd/cp to /sdcard)"},
        {"help", "show this help"},
        {"clear", "clear the terminal screen"},
        {"pwd", "show current directory"},
        {"cd [folder]", "change directory (cd ~ = home)"},
        {"ls [folder]", "list files in the project folder (current folder)"},
        {"cp <src> <dst>", "copy file/folder (e.g. cp /sdcard/a.txt ~/a.txt)"},
        {"mv <src> <dst>", "move/rename a file or folder"},
        {"touch <file>", "create an empty file or update its time"},
        {"echo <text> [> file]", "print text or write it to a file"},
        {"head / tail [-n N] <file>", "show start / end of a file"},
        {"grep [-i] [-v] <pattern> <file>", "find matching lines"},
        {"wc [-l] <file>", "count lines, words, and bytes"},
        {"find [folder] [-name pattern]", "search for files/folders"},
        {"unzip <file.zip> [-d folder]", "extract a zip file"},
        {"tar -czf <archive.tar.gz> <file>", "create a tar.gz archive"},
        {"tar -xzf <archive> [-C folder]", "extract a tar / tar.gz archive"},
        {"gzip <file>", "compress a file to .gz"},
        {"gunzip <file.gz>", "decompress a .gz file"},
        {"cat, mkdir, rm", "Android shell commands"},
        {"py <file.py>", "run a Python file"},
        {"serve [file.html]", "run server at http://localhost:8080 (file.html becomes the home page)"},
        {"serve stop", "stop the server"},
        {"apikey <key>", "save Gemini API key (apikey = show status)"},
        {"model [name]", "show/change Gemini model (e.g. model gemini-2.5-flash)"},
        {"models", "list available Gemini models"},
        {"ask <question>", "ask Gemini AI"},
        {"nano <file>", "edit a file inside the app (SAVE / EXIT)"},
        {"logo [reload|reset]", "change ASCII logo via ~/logo.txt"},
        {"bahasa <id|en|fr>", "change language (Indonesia / English / Fran\u00e7ais)"},
        {"linuxemu", "open the LinuxEmu desktop"},
        {"settings", "open settings (language, notifications, about)"},
        {"bash <file.sh>", "run a shell script (uses Android sh)"},
        {"history [-c]", "show / clear command history (saved permanently)"},
        {"wget <url> [name]", "download a file to /sdcard/Download (with progress)"},
        {"curl <url>", "fetch a URL and show its content"},
        {"whoami", "show user name"},
        {"uname", "show system info"},
        {"date", "show date and time"},
        {"exit", "exit the app"}
    };

    private static final String[][] HELP_FR = {
        {"shell", "shell interactif (PTY), tapez exit pour quitter"},
        {"linux", "shell Linux interactif dans proot (sans argument)"},
        {"bootstrap status", "verifier le bootstrap style Termux (install / download)"},
        {"xn status", "libs supplementaires: bootxn, adbxn, windxn"},
        {"xc add <a> <b>", "additionner deux nombres via le C natif (JNI)"},
        {"linux setup", "installer le rootfs Linux depuis ~/linux-rootfs.tar.gz"},
        {"linux <commande>", "exécuter une commande dans un vrai Linux (proot)"},
        {"pkg list", "lister les commandes disponibles (pkg search / install)"},
        {"rm", "supprimer un fichier, ou un dossier avec rm -r"},
        {"izin", "demander l'accès au stockage (requis avant cd/cp vers /sdcard)"},
        {"help", "afficher cette aide"},
        {"clear", "effacer l'écran du terminal"},
        {"pwd", "afficher le dossier actuel"},
        {"cd [dossier]", "changer de dossier (cd ~ = accueil)"},
        {"ls [dossier]", "lister les fichiers du projet (dossier actuel)"},
        {"cp <source> <cible>", "copier un fichier/dossier (ex: cp /sdcard/a.txt ~/a.txt)"},
        {"mv <source> <cible>", "déplacer/renommer un fichier ou dossier"},
        {"touch <fichier>", "créer un fichier vide ou mettre à jour sa date"},
        {"echo <texte> [> fichier]", "afficher du texte ou l’écrire dans un fichier"},
        {"head / tail [-n N] <fichier>", "afficher le début / la fin d’un fichier"},
        {"grep [-i] [-v] <motif> <fichier>", "chercher les lignes correspondantes"},
        {"wc [-l] <fichier>", "compter lignes, mots et octets"},
        {"find [dossier] [-name motif]", "chercher des fichiers/dossiers"},
        {"unzip <fichier.zip> [-d dossier]", "extraire un fichier zip"},
        {"tar -czf <archive.tar.gz> <fichier>", "créer une archive tar.gz"},
        {"tar -xzf <archive> [-C dossier]", "extraire une archive tar / tar.gz"},
        {"gzip <fichier>", "compresser en .gz"},
        {"gunzip <fichier.gz>", "décompresser un fichier .gz"},
        {"cat, mkdir, rm", "commandes shell Android"},
        {"py <fichier.py>", "exécuter un fichier Python"},
        {"serve [fichier.html]", "lancer le serveur sur http://localhost:8080 (fichier.html = page d'accueil)"},
        {"serve stop", "arrêter le serveur"},
        {"apikey <clé>", "enregistrer la clé API Gemini (apikey = voir l'état)"},
        {"model [nom]", "voir/changer le modèle Gemini (ex: model gemini-2.5-flash)"},
        {"models", "lister les modèles Gemini disponibles"},
        {"ask <question>", "demander à l'IA Gemini"},
        {"nano <fichier>", "éditer un fichier dans l'app (SIMPAN / KELUAR)"},
        {"logo [reload|reset]", "changer le logo ASCII via ~/logo.txt"},
        {"bahasa <id|en|fr>", "changer la langue (Indonésien / Anglais / Français)"},
        {"linuxemu", "ouvrir le bureau LinuxEmu"},
        {"settings", "ouvrir les paramètres (langue, notifications, à propos)"},
        {"bash <fichier.sh>", "exécuter un script shell (sh d'Android)"},
        {"history [-c]", "voir / effacer l'historique (sauvegardé en permanence)"},
        {"wget <url> [nom]", "télécharger un fichier dans /sdcard/Download (avec progression)"},
        {"curl <url>", "récupérer le contenu d'une URL et l'afficher"},
        {"whoami", "afficher le nom d'utilisateur"},
        {"uname", "afficher les infos système"},
        {"date", "afficher la date et l'heure"},
        {"exit", "quitter l'application"}
    };

    private void updatePrompt() {
        promptView.setText(promptText());
    }

    private String promptText() {
        String home = homeDir.getPath();
        String cur = cwd.getPath();
        String dir;
        if (cur.equals(home)) {
            dir = "~";
        } else if (cur.startsWith(home + File.separator)) {
            dir = "~" + cur.substring(home.length());
        } else {
            dir = cur;
        }
        if (dir.length() > 24) dir = "..." + dir.substring(dir.length() - 21);
        return dir + " $ ";
    }

    private void appendOutput(String s) {
        outBuf.append(s);
        if (outBuf.length() > MAX_OUTPUT_CHARS) {
            outBuf.delete(0, outBuf.length() - MAX_OUTPUT_CHARS);
        }
        outputView.setText(outBuf.toString());
        scrollView.post(() -> scrollView.fullScroll(View.FOCUS_DOWN));
    }

    private void clearScreen() {
        outBuf.setLength(0);
        if (logoView != null) logoView.setVisibility(View.GONE);
        outputView.setText("");
    }

    private void setInput(String s) {
        input.setText(s);
        input.setSelection(s.length());
    }

    /** Enter: kirim perintah, lalu keyboard dan kursor tetap di kolom input (seperti Termux). */
    private void onEnter() {
        submitInput();
        keepKeyboard();
    }

    private void keepKeyboard() {
        input.requestFocus();
        input.post(() -> {
            InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
            if (imm != null) imm.showSoftInput(input, 0);
        });
    }

    private void submitInput() {
        String cmd = input.getText().toString();
        if (termActive) {
            input.setText("");
            Pty.write(cmd + "\n");
            return;
        }
        if (busy) {
            appendOutput(t("busy") + "\n");
            setInput(cmd);
            return;
        }
        input.setText("");
        appendOutput(promptText() + cmd + "\n");

        String trimmed = cmd.trim();
        if (trimmed.isEmpty()) return;

        if (!trimmed.equals("clear")) {
            history.add(trimmed);
            historyIndex = history.size();
            saveHistoryLine(trimmed);
        }
        execute(trimmed);
    }

    private void execute(String line) {
        String[] parts = line.split("\\s+");
        String name = parts[0];
        String[] args = Arrays.copyOfRange(parts, 1, parts.length);

        switch (name) {
            case "help":
                printHelp(args);
                break;
            case "clear":
                clearScreen();
                break;
            case "izin":
                requestStorage();
                break;
            case "npm":
                npmCommand(args);
                break;
            case "linux":
                linuxCommand(args);
                break;
            case "xc":
                xcCommand(args);
                break;
            case "xn":
                xnCommand(args);
                break;
            case "bootstrap":
                bootstrapCommand(args);
                break;
            case "shell":
                startTerm("/system/bin/sh", "/system/bin/sh -i");
                break;
            case "pkg":
            case "apt":
            case "apt-get":
                pkgCommand(args);
                break;
            case "web":
                webCommand(args);
                break;
            case "cd":
                changeDir(args.length == 0 ? "~" : args[0]);
                break;
            case "pwd":
                appendOutput(cwd.getPath() + "\n");
                break;
            case "serve":
                serveCommand(args);
                break;
            case "py":
            case "python":
            case "python3":
                runPythonScript(line.substring(name.length()));
                break;
            case "linuxemu":
                Intent di = new Intent(MainActivity.this, NativeDesktopActivity.class);
                di.putExtra("lang", prefs().getString("lang", "id"));
                startActivity(di);
                break;
            case "bash":
            case "sh":
                if (args.length == 0) {
                    appendOutput("penggunaan: bash <file.sh>\n");
                } else {
                    // Buka di halaman Script terpisah (input interaktif, tidak spam)
                    Intent si = new Intent(MainActivity.this, ScriptActivity.class);
                    si.putExtra("path", resolve(args[0]).getPath());
                    si.putExtra("dir", cwd.getPath());
                    si.putExtra("name", args[0]);
                    startActivity(si);
                }
                break;
            case "rm":
            case "mv":
            case "touch":
            case "echo":
            case "head":
            case "tail":
            case "grep":
            case "wc":
            case "find":
            case "unzip":
            case "tar":
            case "gzip":
            case "gunzip":
                toolCommand(name, line.substring(name.length()).trim(), args);
                break;
            case "wget":
                downloadCommand(args);
                break;
            case "curl":
                curlCommand(args);
                break;
            case "whoami":
                appendOutput("root\n");
                break;
            case "uname":
                appendOutput("Linux localhost\n");
                break;
            case "date":
                appendOutput(new java.util.Date().toString() + "\n");
                break;
            case "ls":
                listFiles(args);
                break;
            case "cp":
                copyCommand(args);
                break;
            case "history":
                if (args.length > 0 && args[0].equals("-c")) {
                    history.clear();
                    historyIndex = 0;
                    historyFile().delete();
                    appendOutput("riwayat dihapus\n");
                } else {
                    StringBuilder hb = new StringBuilder();
                    for (int i = 0; i < history.size(); i++) {
                        hb.append(String.format(Locale.US, "%5d  %s\n", i + 1, history.get(i)));
                    }
                    appendOutput(hb.length() == 0 ? "(riwayat kosong)\n" : hb.toString());
                }
                break;
            case "settings":
                startActivity(new Intent(MainActivity.this, SettingsActivity.class));
                break;
            case "bahasa":
            case "lang":
                langCommand(args);
                break;
            case "logo":
                logoCommand(args);
                break;
            case "nano":
                openEditor(args);
                break;
            case "apikey":
                setApiKey(args);
                break;
            case "model":
                setModel(args);
                break;
            case "models":
                listModels();
                break;
            case "ask":
                askAi(line.substring(name.length()).trim());
                break;
            case "exit":
                finish();
                break;
            default:
                runShell(line);
                break;
        }
    }

    private File resolve(String p) {
        File f;
        if (p.equals("~")) {
            f = homeDir;
        } else if (p.startsWith("~/")) {
            f = new File(homeDir, p.substring(2));
        } else if (p.startsWith("/")) {
            f = new File(p);
        } else {
            f = new File(cwd, p);
        }
        try {
            return f.getCanonicalFile();
        } catch (IOException e) {
            return f.getAbsoluteFile();
        }
    }

    private void changeDir(String target) {
        File dest = resolve(target);
        if (!requireStorage(dest)) return;
        if (dest.isDirectory()) autoExtractHere(dest);
        if (!dest.isDirectory()) {
            appendOutput("bash: cd: " + target + ": Tidak ada file atau direktori seperti itu\n");
            return;
        }
        cwd = dest;
        saveCwd();
        updatePrompt();
    }

    private void initPython() {
        try {
            Class<?> pyCls = Class.forName("com.chaquo.python.Python");
            Class<?> platCls = Class.forName("com.chaquo.python.Platform");
            Class<?> androidCls = Class.forName("com.chaquo.python.android.AndroidPlatform");
            boolean started = (Boolean) pyCls.getMethod("isStarted").invoke(null);
            if (!started) {
                Object platform = androidCls.getConstructor(Context.class).newInstance(this);
                pyCls.getMethod("start", platCls).invoke(null, platform);
            }
            pythonReady = true;
        } catch (Throwable t) {
            pythonReady = false;
        }
    }

    private void runPythonScript(final String rest) {
        final String argLine = rest.trim();
        if (argLine.isEmpty()) {
            appendOutput("penggunaan: py <file.py> [argumen]\n");
            return;
        }
        if (!pythonReady) {
            appendOutput("python: runtime Python tidak tersedia di build ini.\n"
                    + "Build dari Android Studio (Gradle) agar Chaquopy ikut terpasang.\n");
            return;
        }
        final int id = ++runCounter;
        final File dir = cwd;
        busy = true;

        new Thread(() -> {
            String result;
            try {
                Class<?> pyCls = Class.forName("com.chaquo.python.Python");
                Object py = pyCls.getMethod("getInstance").invoke(null);
                Object runner = pyCls.getMethod("getModule", String.class)
                        .invoke(py, "linuxshking_runner");
                Class<?> pyObjCls = Class.forName("com.chaquo.python.PyObject");
                Object r = pyObjCls.getMethod("callAttr", String.class, Object[].class)
                        .invoke(runner, "run_file", new Object[]{dir.getPath(), argLine});
                result = String.valueOf(r);
            } catch (Throwable t) {
                result = "python: " + t + "\n";
            }
            final String out = result;
            ui.post(() -> {
                if (id == runCounter) {
                    busy = false;
                    runningProcess = null;
                }
                appendOutput(out);
            });
        }).start();
    }

    private void runShell(final String cmd) {
        final int id = ++runCounter;
        final File dir = cwd;
        busy = true;

        new Thread(() -> {
            int exit = 0;
            try {
                ProcessBuilder pb = new ProcessBuilder(SHELL, "-c", cmd);
                pb.directory(dir);
                pb.redirectErrorStream(true);
                pb.redirectInput(ProcessBuilder.Redirect.from(new File("/dev/null")));
                Map<String, String> env = pb.environment();
                env.put("HOME", homeDir.getPath());
                env.put("PWD", dir.getPath());
                env.put("USER", USER);
                env.put("LOGNAME", USER);
                env.put("SHELL", SHELL);
                env.put("TERM", "xterm-256color");
                env.put("PATH", usrBin.getPath() + ":/system/bin:/system/xbin:/vendor/bin");

                Process p = pb.start();
                runningProcess = p;

                try (Reader r = new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8)) {
                    char[] buf = new char[1024];
                    int n;
                    while ((n = r.read(buf)) != -1) {
                        final String chunk = new String(buf, 0, n);
                        ui.post(() -> appendOutput(chunk));
                    }
                }
                exit = p.waitFor();
            } catch (Throwable e) {
                final String msg = String.valueOf(e.getMessage());
                ui.post(() -> appendOutput("bash: " + msg + "\n"));
                exit = -1;
            }

            final int code = exit;
            ui.post(() -> {
                if (id == runCounter) {
                    busy = false;
                    runningProcess = null;
                }
                if (code > 0) appendOutput("[keluar " + code + "]\n");
            });
        }).start();
    }

    private void serveCommand(String[] args) {
        if (args.length > 0 && args[0].equals("stop")) {
            stopServer();
            return;
        }
        int port = DEFAULT_PORT;
        File root = cwd;
        String page = null;
        for (String a : args) {
            if (a.matches("\\d{1,5}")) {
                port = Integer.parseInt(a);
            } else {
                File f = resolve(a);
                if (f.isFile() && (a.endsWith(".html") || a.endsWith(".htm"))) {
                    root = f.getParentFile();
                    page = f.getName();
                } else if (f.isDirectory()) {
                    root = f;
                    page = null;
                } else {
                    appendOutput("serve: file/folder tidak ditemukan: " + a + "\n");
                    return;
                }
            }
        }
        serveDefault = page;
        startServer(port, root);
    }

    private void startServer(final int port, final File root) {
        if (serving) {
            appendOutput("serve: sudah berjalan di http://localhost:" + servePort
                    + " (ketik 'serve stop' untuk berhenti)\n");
            return;
        }
        if (port < 1024 || port > 65535) {
            appendOutput("serve: port harus antara 1024 - 65535\n");
            return;
        }
        final ServerSocket ss;
        try {
            ss = new ServerSocket(port, 50, InetAddress.getByName("127.0.0.1"));
        } catch (IOException e) {
            appendOutput("serve: gagal membuka port " + port + " (" + e.getMessage() + ")\n");
            return;
        }
        serverSocket = ss;
        servePort = port;
        serving = true;
        appendOutput("Melayani " + root.getPath() + "\n"
                + "Buka di browser: http://localhost:" + port + "\n"
                + "Ketik 'serve stop' untuk berhenti.\n");

        Thread t = new Thread(() -> {
            while (serving) {
                try {
                    final Socket client = ss.accept();
                    new Thread(() -> handleClient(client, root)).start();
                } catch (IOException e) {
                    break;
                }
            }
        }, "serve-accept");
        t.setDaemon(true);
        t.start();
    }

    private void stopServer() {
        if (!serving) {
            appendOutput("serve: tidak ada server yang berjalan\n");
            return;
        }
        serving = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (IOException ignored) {
        }
        serverSocket = null;
        appendOutput("serve: server dihentikan\n");
    }

    private void handleClient(Socket client, File root) {
        String method = "-";
        String path = "-";
        int status = 500;
        try (Socket s = client) {
            BufferedReader in = new BufferedReader(
                    new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
            String requestLine = in.readLine();
            if (requestLine == null) return;
            String header;
            while ((header = in.readLine()) != null && !header.isEmpty()) {
            }

            String[] parts = requestLine.split(" ");
            method = parts[0];
            String target = parts.length > 1 ? parts[1] : "/";
            int q = target.indexOf('?');
            if (q >= 0) target = target.substring(0, q);
            path = URLDecoder.decode(target, "UTF-8");

            OutputStream out = s.getOutputStream();
            boolean head = method.equals("HEAD");

            if (!method.equals("GET") && !head) {
                status = 405;
                sendText(out, 405, "Metode Tidak Diizinkan", "405 Metode Tidak Diizinkan", head);
            } else {
                File file = new File(root, path);
                if (path.equals("/") && serveDefault != null) file = new File(root, serveDefault);
                if (file.isDirectory()) file = new File(file, "index.html");

                String rootPath = root.getCanonicalPath();
                String filePath = file.getCanonicalPath();
                if (!filePath.equals(rootPath) && !filePath.startsWith(rootPath + File.separator)) {
                    status = 403;
                    sendText(out, 403, "Dilarang", "403 Dilarang", head);
                } else if (!file.isFile()) {
                    status = 404;
                    sendText(out, 404, "Tidak Ditemukan", "404 Tidak Ditemukan: " + path, head);
                } else {
                    byte[] body;
                    try (InputStream fin = new FileInputStream(file)) {
                        body = readAll(fin);
                    }
                    status = 200;
                    writeResponse(out, 200, "OK", mimeType(file.getName()), body, head);
                }
            }
        } catch (Throwable e) {
            status = 500;
        } finally {
            final String log = method + " " + path + " " + status;
            ui.post(() -> appendOutput("[serve] " + log + "\n"));
        }
    }

    private void sendText(OutputStream out, int code, String reason, String text, boolean head)
            throws IOException {
        writeResponse(out, code, reason, "text/plain; charset=utf-8",
                text.getBytes(StandardCharsets.UTF_8), head);
    }

    private void writeResponse(OutputStream out, int code, String reason, String mime,
                               byte[] body, boolean head) throws IOException {
        String header = "HTTP/1.1 " + code + " " + reason + "\r\n"
                + "Content-Type: " + mime + "\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Connection: close\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.UTF_8));
        if (!head) out.write(body);
        out.flush();
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
        return bos.toByteArray();
    }

    private static String mimeType(String name) {
        String n = name.toLowerCase(Locale.US);
        if (n.endsWith(".html") || n.endsWith(".htm")) return "text/html; charset=utf-8";
        if (n.endsWith(".css")) return "text/css; charset=utf-8";
        if (n.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (n.endsWith(".json")) return "application/json; charset=utf-8";
        if (n.endsWith(".txt") || n.endsWith(".md") || n.endsWith(".py")) return "text/plain; charset=utf-8";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".gif")) return "image/gif";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private void createWelcomePage() {
        File index = new File(homeDir, "index.html");
        if (index.exists()) return;
        String html = "<!DOCTYPE html><html><head><meta charset=\"utf-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
                + "<title>LinuxSHKing</title></head>"
                + "<body style=\"background:#000;color:#0f0;font-family:monospace;padding:16px\">"
                + "<h1>Server LinuxSHKing OK</h1>"
                + "<p>Edit file ini, lalu jalankan: <b>serve</b></p>"
                + "</body></html>";
        try (FileOutputStream fos = new FileOutputStream(index)) {
            fos.write(html.getBytes(StandardCharsets.UTF_8));
        } catch (IOException ignored) {
        }
    }

    /** Simpan folder aktif supaya terminal tidak kembali ke ~ setiap dibuka. */
    private void saveCwd() {
        prefs().edit().putString("cwd", cwd.getPath()).apply();
    }

    private android.content.SharedPreferences prefs() {
        return getSharedPreferences("linuxshking", MODE_PRIVATE);
    }

    private String currentModel() {
        return prefs().getString("model", DEFAULT_MODEL);
    }

    private void setApiKey(String[] args) {
        if (args.length == 0 || args[0].isEmpty()) {
            String k = prefs().getString("apikey", "");
            if (k.isEmpty()) {
                appendOutput("apikey: belum diisi. Pakai: apikey <API_KEY_GEMINI>\n");
            } else {
                String masked = k.length() > 8 ? k.substring(0, 4) + "..." + k.substring(k.length() - 4) : "****";
                appendOutput("apikey: tersimpan (" + masked + ")\n");
            }
            return;
        }
        prefs().edit().putString("apikey", args[0]).apply();
        appendOutput("apikey: tersimpan\n");
    }

    private void setModel(String[] args) {
        if (args.length == 0 || args[0].isEmpty()) {
            appendOutput("model aktif: " + currentModel() + "\n"
                    + "Ganti dengan: model <nama>  (lihat daftar: models)\n");
            return;
        }
        prefs().edit().putString("model", args[0]).apply();
        if (args[0].equals("auto")) prefs().edit().remove("auto_model").apply();
        appendOutput("model diganti ke: " + args[0] + "\n");
    }

    private String httpGemini(String urlStr, String method, String body, String key) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        try {
            conn.setRequestMethod(method);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("x-goog-api-key", key);
            if (body != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body.getBytes(StandardCharsets.UTF_8));
                }
            }
            int code = conn.getResponseCode();
            InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String resp = in == null ? "" : new String(readAll(in), StandardCharsets.UTF_8);
            if (code >= 400) {
                throw new IOException("HTTP " + code + ": " + resp);
            }
            return resp;
        } finally {
            conn.disconnect();
        }
    }

    private void listModels() {
        final String key = prefs().getString("apikey", "");
        if (key.isEmpty()) {
            appendOutput("ai: API key belum diisi. Pakai: apikey <API_KEY_GEMINI>\n");
            return;
        }
        busy = true;
        new Thread(() -> {
            String out;
            try {
                String resp = httpGemini(GEMINI_BASE + "/models", "GET", null, key);
                JSONArray arr = new JSONObject(resp).getJSONArray("models");
                StringBuilder sb = new StringBuilder("Model tersedia:\n");
                for (int i = 0; i < arr.length(); i++) {
                    String n = arr.getJSONObject(i).optString("name", "");
                    if (n.startsWith("models/")) n = n.substring(7);
                    sb.append("  ").append(n).append("\n");
                }
                out = sb.toString();
            } catch (Throwable e) {
                out = "models: gagal - " + e.getMessage() + "\n";
            }
            final String result = out;
            ui.post(() -> {
                busy = false;
                appendOutput(result);
            });
        }).start();
    }

    private void askAi(final String question) {
        if (question.isEmpty()) {
            appendOutput("penggunaan: ask <pertanyaan>\n");
            return;
        }
        final String key = prefs().getString("apikey", "");
        if (key.isEmpty()) {
            appendOutput("ask: API key belum diisi. Pakai: apikey <API_KEY_GEMINI>\n");
            return;
        }
        final String chosen = currentModel();
        busy = true;
        appendOutput("[ask] berpikir...\n");
        new Thread(() -> {
            String out = null;
            try {
                String cached = prefs().getString("auto_model", "");
                List<String> cands;
                if (!chosen.equals("auto")) {
                    cands = Collections.singletonList(chosen);
                } else if (!cached.isEmpty()) {
                    cands = Collections.singletonList(cached);
                } else {
                    cands = pickModels(key);
                }
                if (cands.isEmpty()) {
                    throw new IOException("tidak ada model Gemini yang cocok untuk API key ini");
                }
                String lastErr = "";
                for (String mdl : cands) {
                    try {
                        String text = generateText(mdl, question, key);
                        out = "[" + mdl + "]\n" + text + "\n";
                        if (chosen.equals("auto")) prefs().edit().putString("auto_model", mdl).apply();
                        break;
                    } catch (IOException e) {
                        lastErr = String.valueOf(e.getMessage());
                        if (lastErr.startsWith("HTTP 401") || lastErr.startsWith("HTTP 403")) break;
                    }
                }
                if (out == null) {
                    // model yang tersimpan gagal: hapus agar dicari ulang saat berikutnya
                    if (chosen.equals("auto") && !cached.isEmpty()) {
                        prefs().edit().remove("auto_model").apply();
                    }
                    out = "ask: gagal - " + lastErr + "\n";
                }
            } catch (Throwable e) {
                out = "ask: gagal - " + e.getMessage() + "\n";
            }
            final String result = out;
            ui.post(() -> {
                busy = false;
                appendOutput(result);
            });
        }).start();
    }

    private String generateText(String mdl, String question, String key) throws Exception {
        String quoted = JSONObject.quote(question);
        // Jawaban dibatasi & model 2.5 flash dibuat tidak berpikir panjang agar lebih cepat
        String genCfg = mdl.contains("2.5-flash")
                ? "{\"maxOutputTokens\":1024,\"thinkingConfig\":{\"thinkingBudget\":0}}"
                : "{\"maxOutputTokens\":1024,\"thinkingConfig\":{\"thinkingLevel\":\"minimal\"}}";
        String resp = null;
        for (int attempt = 1; attempt <= 3; attempt++) {
            String body = "{\"contents\":[{\"parts\":[{\"text\":" + quoted + "}]}],\"generationConfig\":" + genCfg + "}";
            try {
                resp = httpGemini(GEMINI_BASE + "/models/" + mdl + ":generateContent", "POST", body, key);
                break;
            } catch (IOException e) {
                String m = String.valueOf(e.getMessage());
                if (m.startsWith("HTTP 400") && genCfg.contains("thinkingConfig")) {
                    // model tidak mendukung thinkingConfig: ulangi tanpa itu
                    genCfg = "{\"maxOutputTokens\":1024}";
                    continue;
                }
                boolean busyServer = m.startsWith("HTTP 503") || m.startsWith("HTTP 429");
                if (!busyServer || attempt == 3) throw e;
                Thread.sleep(2000L * attempt);
            }
        }
        JSONObject o = new JSONObject(resp);
        return o.getJSONArray("candidates").getJSONObject(0)
                .getJSONObject("content").getJSONArray("parts")
                .getJSONObject(0).getString("text");
    }

    // Ambil daftar model dari API key, hanya yang bisa generateContent dan untuk chat
    private List<String> pickModels(String key) throws Exception {
        String resp = httpGemini(GEMINI_BASE + "/models", "GET", null, key);
        JSONArray arr = new JSONObject(resp).getJSONArray("models");
        List<String> names = new ArrayList<>();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject m = arr.getJSONObject(i);
            String n = m.optString("name", "");
            if (n.startsWith("models/")) n = n.substring(7);
            if (!n.startsWith("gemini")) continue;
            if (isNonChatModel(n)) continue;
            JSONArray meth = m.optJSONArray("supportedGenerationMethods");
            if (meth == null || !meth.toString().contains("generateContent")) continue;
            names.add(n);
        }
        Collections.sort(names, (x, y) -> Integer.compare(rankModel(x), rankModel(y)));
        return names;
    }

    private boolean isNonChatModel(String n) {
        String[] bad = {"tts", "image", "transcribe", "embedding", "robotics", "computer-use",
                "lyria", "omni", "live", "deep-research", "customtools", "nano-banana"};
        for (String b : bad) if (n.contains(b)) return true;
        return false;
    }

    private int rankModel(String n) {
        String[] pref = {"2.5-flash-lite", "2.5-flash", "flash-lite-latest", "flash-latest", "2.5-pro", "pro-latest", "3-flash", "3.1-pro",
                "3.5-flash", "3.6-flash", "3.7-flash", "3.8-flash", "flash", "pro"};
        for (int i = 0; i < pref.length; i++) if (n.contains(pref[i])) return i;
        return 99;
    }

    // ===== Layar terminal tersimpan saat aplikasi ditutup =====
    private File screenFile() {
        return new File(getFilesDir(), "screen.txt");
    }

    private void restoreScreen() {
        File f = screenFile();
        if (!f.isFile()) return;
        try (InputStream in = new FileInputStream(f)) {
            outBuf.append(new String(readAll(in), StandardCharsets.UTF_8));
        } catch (IOException ignored) {
        }
        if (outBuf.length() > MAX_OUTPUT_CHARS) {
            outBuf.delete(0, outBuf.length() - MAX_OUTPUT_CHARS);
        }
    }

    private void saveScreen() {
        try (FileOutputStream fos = new FileOutputStream(screenFile())) {
            fos.write(outBuf.toString().getBytes(StandardCharsets.UTF_8));
        } catch (IOException ignored) {
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        saveScreen();
    }

    @Override
    public void onBackPressed() {
        if (editorOpen) {
            closeEditor(editorName);
        } else {
            super.onBackPressed();
        }
    }

    private void copyAll() {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        String logo = logoView.getVisibility() == View.VISIBLE ? logoView.getText().toString() + "\n" : "";
        cm.setPrimaryClip(ClipData.newPlainText("LinuxSHKing", logo + outBuf.toString()));
        Toast.makeText(this, "Semua teks disalin", Toast.LENGTH_SHORT).show();
    }

    private void pasteClipboard() {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (cm != null && cm.hasPrimaryClip() && cm.getPrimaryClip().getItemCount() > 0) {
            CharSequence t = cm.getPrimaryClip().getItemAt(0).coerceToText(this);
            input.requestFocus();
            insertAtCursor(t.toString().replace("\n", " "));
            showKeyboard();
        }
    }

    private TextView makeBarKey(String text) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextColor(Color.WHITE);
        t.setTypeface(Typeface.MONOSPACE);
        t.setTextSize(13f);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(10), dp(6), dp(10), dp(6));
        t.setBackgroundColor(Color.parseColor("#2A2A2A"));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMargins(dp(3), 0, dp(3), 0);
        t.setLayoutParams(lp);
        return t;
    }

    // Editor nano di dalam aplikasi: tempel / ketik kode, lalu SIMPAN dan KELUAR
    private void openEditor(String[] args) {
        if (args.length == 0 || args[0].isEmpty()) {
            appendOutput("penggunaan: nano <nama_file>\n");
            return;
        }
        final File f = resolve(args[0]);
        if (f.isDirectory()) {
            appendOutput("nano: " + args[0] + " adalah folder\n");
            return;
        }
        String initial = "";
        if (f.isFile()) {
            try (InputStream in = new FileInputStream(f)) {
                initial = new String(readAll(in), StandardCharsets.UTF_8);
            } catch (IOException e) {
                appendOutput("nano: gagal membaca " + args[0] + "\n");
                return;
            }
        }

        LinearLayout ed = new LinearLayout(this);
        ed.setOrientation(LinearLayout.VERTICAL);
        ed.setBackgroundColor(Color.BLACK);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor("#1A1A1A"));
        bar.setPadding(dp(6), dp(6), dp(6), dp(6));

        TextView title = new TextView(this);
        title.setText("nano  " + f.getName());
        title.setTextColor(Color.WHITE);
        title.setTypeface(Typeface.MONOSPACE);
        title.setTextSize(13f);
        bar.addView(title, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        TextView saveBtn = makeBarKey("SIMPAN");
        TextView exitBtn = makeBarKey("KELUAR");
        bar.addView(saveBtn);
        bar.addView(exitBtn);

        final EditText et = new EditText(this);
        et.setText(initial);
        et.setTypeface(Typeface.MONOSPACE);
        et.setTextColor(Color.WHITE);
        et.setHighlightColor(Color.parseColor("#55FFFFFF"));
        et.setBackgroundColor(Color.BLACK);
        et.setGravity(Gravity.TOP | Gravity.START);
        et.setTextSize(fontSize);
        et.setPadding(dp(8), dp(8), dp(8), dp(8));
        et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE
                | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);

        ed.addView(bar, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        ed.addView(et, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        saveBtn.setOnClickListener(v -> {
            try {
                File parent = f.getParentFile();
                if (parent != null) parent.mkdirs();
                try (FileOutputStream fos = new FileOutputStream(f)) {
                    fos.write(et.getText().toString().getBytes(StandardCharsets.UTF_8));
                }
                Toast.makeText(MainActivity.this, "Tersimpan: " + f.getName(), Toast.LENGTH_SHORT).show();
            } catch (IOException e) {
                Toast.makeText(MainActivity.this, "Gagal simpan: " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        });
        exitBtn.setOnClickListener(v -> closeEditor(f.getName()));

        editorOpen = true;
        editorName = f.getName();
        setContentView(ed);
        et.requestFocus();
        et.postDelayed(() -> {
            InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
            if (imm != null) imm.showSoftInput(et, InputMethodManager.SHOW_FORCED);
        }, 300);
    }

    private void closeEditor(String name) {
        editorOpen = false;
        setContentView(mainRoot);
        updatePrompt();
        appendOutput("[nano] keluar dari " + name + "\n");
    }

    // ===== Bahasa =====
    private String lang() {
        return prefs().getString("lang", "id");
    }

    private String t(String key) {
        String l = lang();
        boolean fr = l.equals("fr");
        boolean en = l.equals("en");
        switch (key) {
            case "working":
                return fr ? "en cours..." : en ? "working..." : "sedang berjalan...";
            case "copyright":
                return fr ? "(c) 2017 LinuxSHKing. Tous droits r\u00e9serv\u00e9s."
                        : en ? "(c) 2017 LinuxSHKing. All rights reserved."
                        : "(c) 2017 LinuxSHKing. Hak Cipta Dilindungi.";
            case "hint":
                return fr ? "Tapez 'help' pour voir les commandes disponibles."
                        : en ? "Type 'help' to see available commands."
                        : "Ketik 'help' untuk melihat perintah yang tersedia.";
            case "help_header":
                return fr ? "Commandes disponibles:"
                        : en ? "Available commands:"
                        : "Perintah yang tersedia:";
            case "busy":
                return fr ? "[!] Une commande est encore en cours. Attendez ou redemarrez l'application."
                        : en ? "[!] A command is still running. Wait or restart the app."
                        : "[!] Perintah masih berjalan. Tunggu atau restart aplikasi.";
            case "lang_set":
                return fr ? "Langue : Francais"
                        : en ? "Language: English"
                        : "Bahasa: Indonesia";
            case "lang_usage":
                return fr ? "usage: bahasa <id|en|fr>"
                        : en ? "usage: lang <id|en|fr>"
                        : "penggunaan: bahasa <id|en|fr>";
            case "lang_bad":
                return fr ? "Langue inconnue. Choisissez: id, en, fr"
                        : en ? "Unknown language. Choose: id, en, fr"
                        : "Bahasa tidak dikenal. Pilih: id, en, fr";
            default:
                return key;
        }
    }

    private void langCommand(String[] args) {
        if (args.length == 0 || args[0].isEmpty()) {
            appendOutput(t("lang_usage") + "\n");
            return;
        }
        String l = args[0].toLowerCase(Locale.US);
        if (!l.equals("id") && !l.equals("en") && !l.equals("fr")) {
            appendOutput(t("lang_bad") + "\n");
            return;
        }
        prefs().edit().putString("lang", l).apply();
        appendOutput(t("lang_set") + "\n");
    }

    @Override
    protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        fromEmu = intent.getBooleanExtra("fromEmu", false);
        if (exitEmuBtn != null) exitEmuBtn.setVisibility(fromEmu ? View.VISIBLE : View.GONE);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == SessionNotifier.REQ_NOTIF) SessionNotifier.show(this);
        if (requestCode == REQ_STORAGE) {
            storageWaiting = false;
            appendOutput(storageOk() ? "izin penyimpanan aktif.\n" : "izin ditolak. Ketik izin untuk mencoba lagi.\n");
        }
    }

    // ===== Riwayat perintah yang tersimpan permanen =====
    private static final int MAX_HISTORY = 500;

    private File historyFile() {
        return new File(getFilesDir(), "history.txt");
    }

    private void loadHistory() {
        File f = historyFile();
        if (!f.isFile()) return;
        try (BufferedReader br = new BufferedReader(
                new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                if (!line.trim().isEmpty()) history.add(line);
            }
        } catch (IOException ignored) {
        }
        while (history.size() > MAX_HISTORY) history.remove(0);
        historyIndex = history.size();
    }

    private void saveHistoryLine(String cmd) {
        try (FileOutputStream fos = new FileOutputStream(historyFile(), true)) {
            fos.write((cmd + "\n").getBytes(StandardCharsets.UTF_8));
        } catch (IOException ignored) {
        }
    }

    // ===== ls: daftar file project =====
    private void listFiles(String[] args) {
        String target = ".";
        for (String a : args) {
            if (!a.startsWith("-")) { target = a; break; }
        }
        File dir = resolve(target);
        if (!requireStorage(dir)) return;
        if (!dir.exists()) {
            appendOutput("ls: " + target + ": tidak ada file atau folder" + "\n");
            return;
        }
        if (dir.isFile()) {
            appendOutput(String.format(Locale.US, "%-32s %10s\n", dir.getName(), humanSize(dir.length())));
            return;
        }
        File[] fs = dir.listFiles();
        if (fs == null) {
            appendOutput("ls: tidak bisa membaca " + target + "\n");
            return;
        }
        if (fs.length == 0) {
            appendOutput("(kosong)\n");
            return;
        }
        Arrays.sort(fs, (x, y) -> {
            if (x.isDirectory() != y.isDirectory()) return x.isDirectory() ? -1 : 1;
            return x.getName().compareToIgnoreCase(y.getName());
        });
        StringBuilder sb = new StringBuilder();
        for (File f : fs) {
            String name = f.getName() + (f.isDirectory() ? "/" : "");
            String size = f.isDirectory() ? "<DIR>" : humanSize(f.length());
            sb.append(String.format(Locale.US, "%-32s %10s\n", name, size));
        }
        appendOutput(sb.toString());
    }

    private String humanSize(long b) {
        if (b < 1024) return b + " B";
        if (b < 1024L * 1024) return String.format(Locale.US, "%.1f KB", b / 1024.0);
        return String.format(Locale.US, "%.1f MB", b / (1024.0 * 1024.0));
    }

    // ===== cp: salin file/folder (termasuk dari /sdcard) =====
    // ===== Sesi shell interaktif (PTY), seperti Termux =====
    private void startTerm(String shell, String line) {
        if (termActive) {
            appendOutput("sesi shell sudah berjalan. Ketik exit untuk keluar.\n");
            return;
        }
        if (!Pty.LOADED) {
            appendOutput("terminal: libptyjni belum termuat (" + Pty.loadError + ")\n");
            return;
        }
        boolean ok = Pty.start(shell, line, cwd.getPath(), homeDir.getPath(),
                usrBin.getPath() + ":/system/bin:/system/xbin");
        if (!ok) {
            appendOutput("terminal: gagal membuka sesi PTY\n");
            return;
        }
        termActive = true;
        appendOutput("[sesi shell aktif. Ketik exit untuk keluar, Ctrl+C untuk menghentikan]\n");
        new Thread(() -> {
            String s;
            while ((s = Pty.read()) != null) {
                final String out = cleanTerm(s);
                if (!out.isEmpty()) runOnUiThread(() -> appendOutput(out));
            }
            runOnUiThread(() -> {
                termActive = false;
                appendOutput("[sesi shell berakhir]\n");
            });
        }, "pty-reader").start();
    }

    /** Buang kode escape ANSI dan karakter kontrol yang belum didukung tampilan ini. */
    private static String cleanTerm(String s) {
        return s.replaceAll("\u001B\\[[0-9;?]*[ -/]*[@-~]", "")
                .replaceAll("\u001B\\][^\u0007]*\u0007", "")
                .replaceAll("\u001B[()][0-9A-Za-z]", "")
                .replace("\r", "")
                .replace("\b", "");
    }

    // ===== bootstrap: pasang rootfs gaya Termux ke usr/ aplikasi (BootstrapInstaller) =====
    private void bootstrapCommand(String[] args) {
        String sub = args.length == 0 ? "status" : args[0];
        final File prefix = BootstrapInstaller.prefixDir(getFilesDir());
        final String newPrefix = prefix.getAbsolutePath();
        switch (sub) {
            case "status":
                appendOutput("bootstrap: " + (BootstrapInstaller.isInstalled(prefix) ? "terpasang" : "belum terpasang")
                        + "\n  prefix: " + newPrefix + "\n");
                break;
            case "install": {
                if (args.length < 2) {
                    appendOutput("penggunaan: bootstrap install <file.zip>\n");
                    return;
                }
                final File zip = resolve(args[1]);
                if (!requireStorage(zip)) return;
                if (!zip.isFile()) {
                    appendOutput("bootstrap: berkas '" + args[1] + "' tidak ada\n");
                    return;
                }
                runTool("bootstrap install", () -> "bootstrap:\n" + BootstrapInstaller.install(zip, prefix, newPrefix));
                break;
            }
            case "download": {
                if (args.length < 2 || !args[1].startsWith("https://")) {
                    appendOutput("penggunaan: bootstrap download https://alamat/bootstrap-aarch64.zip\n");
                    return;
                }
                final String url = args[1];
                final File tmpZip = new File(getFilesDir(), "bootstrap.zip");
                runTool("bootstrap download", () -> {
                    BootstrapInstaller.download(url, tmpZip);
                    String log = BootstrapInstaller.install(tmpZip, prefix, newPrefix);
                    tmpZip.delete();
                    return "bootstrap:\n" + log;
                });
                break;
            }
            default:
                appendOutput("penggunaan: bootstrap status | install <zip> | download <https-url>\n");
        }
    }

    // ===== xc: pemanggilan C native lewat JNI (Xc -> libxcjni.so -> mylib.c) =====
    private void xcCommand(String[] args) {
        String sub = args.length == 0 ? "" : args[0];
        if (!Xc.LOADED) {
            appendOutput("xc: library native belum termuat (" + Xc.loadError + ")\n");
            return;
        }
        xcEnsureExternal();
        switch (sub) {
            case "add":
                if (args.length < 3) {
                    appendOutput("penggunaan: xc add <a> <b>\n");
                    return;
                }
                try {
                    int a = Integer.parseInt(args[1]);
                    int b = Integer.parseInt(args[2]);
                    appendOutput(Xc.add(a, b) + "\n");
                } catch (NumberFormatException e) {
                    appendOutput("xc add: masukkan angka bulat, contoh: xc add 2 3\n");
                }
                break;
            case "version":
                appendOutput("mylib " + Xc.version() + " (lewat JNI, sumber: " + (Xc.external() ? xcSource : "bawaan") + ")\n");
                break;
            case "status":
                appendOutput("xc: native aktif (libxcjni), lib: " + (Xc.external() ? xcSource : "bawaan") + "\n");
                break;
            default:
                appendOutput("penggunaan: xc add <a> <b> | xc version | xc status\n");
        }
    }

    // ===== linux: Linux sungguhan lewat proot (butuh libproot.so dan rootfs) =====
    private File linuxRoot() { return new File(homeDir, ".linux-rootfs"); }
    private File rootfsArchive() { return new File(homeDir, "linux-rootfs.tar.gz"); }
    private File prootBin() { return new File(getApplicationInfo().nativeLibraryDir, "libproot.so"); }
    private File prootLoader() { return new File(getApplicationInfo().nativeLibraryDir, "libloader.so"); }

    private void linuxCommand(String[] args) {
        if (args.length == 0) {
            if (prootBin().isFile() && linuxRoot().isDirectory()) {
                startTerm("/system/bin/sh", prootCommand("exec /bin/sh -l"));
            } else {
                linuxStatus();
            }
            return;
        }
        if (args[0].equals("status")) {
            linuxStatus();
            return;
        }
        if (args[0].equals("setup")) {
            linuxSetup();
            return;
        }
        if (args[0].equals("ubuntu")) {
            linuxUbuntuGuide();
            return;
        }
        if (!prootBin().isFile()) {
            appendOutput("linux: libproot.so belum ada. Lihat LINUX-PROOT.md.\n");
            return;
        }
        if (!linuxRoot().isDirectory()) {
            appendOutput("linux: rootfs belum ada. Taruh linux-rootfs.tar.gz di ~ lalu ketik: linux setup\n");
            return;
        }
        // satu perintah per panggilan (tanpa sesi interaktif); Ctrl+C tetap menghentikannya
        StringBuilder inner = new StringBuilder();
        for (String a : args) inner.append(a).append(' ');
        runShell(prootCommand(inner.toString().trim()));
    }

    /** Panduan pasang Ubuntu 24.04 (arm64) sebagai rootfs proot. Cek URL terbaru di cdimage.ubuntu.com. */
    private void linuxUbuntuGuide() {
        appendOutput("Pasang Ubuntu (rootfs proot):\n"
                + "  1. wget https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/ubuntu-base-24.04.3-base-arm64.tar.gz ~/linux-rootfs.tar.gz\n"
                + "     (sesuaikan nama file dengan yang ada di folder release tersebut)\n"
                + "  2. linux setup\n"
                + "  3. linux apt update && linux apt install -y nano\n"
                + "Catatan: rootfs Ubuntu base belum punya desktop. Desktop dipasang di tahap berikutnya.\n");
    }

    private void linuxStatus() {
        appendOutput("linux status:\n"
                + "  proot   : " + (prootBin().isFile() ? "ada" : "belum ada (taruh di jniLibs)") + "\n"
                + "  rootfs  : " + (linuxRoot().isDirectory() ? "terpasang" : "belum") + "\n"
                + "  arsip   : " + (rootfsArchive().isFile() ? "ada (ketik: linux setup)" : "tidak ada (~/linux-rootfs.tar.gz)") + "\n");
    }

    private void linuxSetup() {
        if (!rootfsArchive().isFile()) {
            appendOutput("linux setup: taruh arsip rootfs di ~/linux-rootfs.tar.gz dulu.\n");
            return;
        }
        if (linuxRoot().isDirectory()) {
            appendOutput("linux: rootfs sudah terpasang. Untuk memasang ulang: rm -r ~/.linux-rootfs\n");
            return;
        }
        final File tmp = new File(homeDir, ".linux-rootfs.partial");
        final File target = linuxRoot();
        runTool("linux setup", () -> {
            Tools.deleteTree(tmp);
            tmp.mkdirs();
            Tools.tarExtract(rootfsArchive(), tmp);
            // DNS di dalam rootfs: tanpa ini apt/apk tidak bisa resolve nama domain
            new File(tmp, "etc").mkdirs();
            try (java.io.FileOutputStream fo = new java.io.FileOutputStream(new File(tmp, "etc/resolv.conf"))) {
                fo.write("nameserver 8.8.8.8\nnameserver 1.1.1.1\n".getBytes("UTF-8"));
            }
            if (!tmp.renameTo(target)) throw new IOException("gagal memindahkan rootfs");
            return "linux: rootfs terpasang. Coba: linux cat /etc/os-release\n";
        });
    }

    private String prootCommand(String inner) {
        File tmpDir = new File(homeDir, ".proot-tmp");
        tmpDir.mkdirs();
        StringBuilder c = new StringBuilder();
        if (prootLoader().isFile()) c.append("PROOT_LOADER=").append(shQuote(prootLoader().getPath())).append(' ');
        c.append("PROOT_TMP_DIR=").append(shQuote(tmpDir.getPath())).append(' ');
        c.append(shQuote(prootBin().getPath()))
         .append(" -0 --link2symlink -r ").append(shQuote(linuxRoot().getPath()))
         .append(" -b /dev -b /proc -b /sys -b /sdcard:/sdcard")
         .append(" -b ").append(shQuote(homeDir.getPath() + ":/root"))
         .append(" -w /root /bin/sh -l -c ").append(shQuote(inner));
        return c.toString();
    }

    private static String shQuote(String s) {
        return "'" + s.replace("'", "'\\''") + "'";
    }

    // ===== pkg / apt: katalog perintah yang sudah ada di aplikasi (tidak ada unduhan paket) =====
    private static final String[][] PKG_BUNDLED = {
            {"nano", "editor", "editor teks: nano <file>"},
            {"python", "bahasa", "jalankan Python: python <file.py> (atau py)"},
            {"bash", "shell", "jalankan skrip shell: bash <file.sh>"},
            {"wget", "jaringan", "unduh berkas: wget <url> [nama]"},
            {"curl", "jaringan", "ambil isi URL: curl <url>"},
            {"unzip", "arsip", "ekstrak ZIP: unzip <file.zip> [-d folder]"},
            {"tar", "arsip", "buat / ekstrak tar.gz"},
            {"gzip", "arsip", "kompres: gzip <file>, buka: gunzip <file.gz>"},
            {"grep", "teks", "cari teks: grep [-i] [-v] <pola> <file>"},
            {"find", "berkas", "cari berkas: find [folder] [-name pola]"},
            {"head", "teks", "baris awal: head [-n N] <file>"},
            {"tail", "teks", "baris akhir: tail [-n N] <file>"},
            {"wc", "teks", "hitung baris, kata, byte: wc [-l] <file>"},
            {"touch", "berkas", "buat berkas kosong: touch <file>"},
            {"mkdir", "berkas", "buat folder: mkdir <nama> (lewat shell Android)"},
            {"cat", "teks", "tampilkan isi berkas: cat <file> (lewat shell Android)"},
            {"npm", "web", "server website localhost: npm start / npm stop"},
            {"serve", "web", "server berkas lama: serve [file.html] / serve stop"},
            {"ask", "ai", "tanya AI: ask <pertanyaan>"}
    };

    // nama yang dikenal pengguna -> paket Alpine (dipasang lewat: linux apk add ...)
    private static final String[][] LINUX_PKG = {
            {"git", "git"}, {"node", "nodejs"}, {"nodejs", "nodejs"}, {"npm", "npm"},
            {"pip", "py3-pip"}, {"gcc", "gcc"}, {"make", "make"}, {"ruby", "ruby"},
            {"vim", "vim"}, {"ssh", "openssh-client"}, {"zip", "zip"}, {"jq", "jq"}, {"sqlite", "sqlite"}
    };

    private static String linuxPackageFor(String name) {
        for (String[] r : LINUX_PKG) if (r[0].equals(name)) return r[1];
        return null;
    }

    private static final String[] PKG_UNAVAILABLE = {"php"};

    private void pkgCommand(String[] args) {
        String sub = args.length == 0 ? "help" : args[0].toLowerCase(Locale.ROOT);
        String arg = args.length > 1 ? args[1].toLowerCase(Locale.ROOT) : "";
        switch (sub) {
            case "list":
            case "ls":
                StringBuilder all = new StringBuilder("Perintah yang tersedia (semua terpasang):\n");
                for (String[] r : PKG_BUNDLED) {
                    all.append("  ").append(r[0]).append("  [").append(r[1]).append("]\n");
                }
                all.append("\nLewat Linux (pkg install, butuh: linux setup):\n  ");
                for (String[] r : LINUX_PKG) all.append(r[0]).append("  ");
                appendOutput(all.toString().trim() + "\n");
                break;
            case "search":
            case "cari":
                if (arg.isEmpty()) {
                    appendOutput("penggunaan: pkg search <kata>\n");
                    return;
                }
                boolean found = false;
                for (String[] r : PKG_BUNDLED) {
                    if (r[0].contains(arg) || r[2].toLowerCase(Locale.ROOT).contains(arg)) {
                        appendOutput("  " + r[0] + " - " + r[2] + "\n");
                        found = true;
                    }
                }
                if (!found) appendOutput("pkg: tidak ada yang cocok dengan '" + arg + "'\n");
                break;
            case "install":
            case "i":
            case "add":
                if (args.length > 1 && args[1].toLowerCase(Locale.ROOT).endsWith(".so")) {
                    pkgInstallLib(args[1]);
                    break;
                }
                if (arg.isEmpty()) {
                    appendOutput("penggunaan: pkg install <nama>\n");
                    return;
                }
                if (isBundled(arg)) {
                    appendOutput("sudah terpasang: " + arg + ". Ketik " + arg + " untuk memakai.\n");
                } else if (linuxPackageFor(arg) != null) {
                    if (!prootBin().isFile() || !linuxRoot().isDirectory()) {
                        appendOutput(arg + " butuh Linux sungguhan. Pasang dulu: lihat LINUX-PROOT.md,\n"
                                + "lalu ketik: linux setup\n");
                    } else {
                        String apk = linuxPackageFor(arg);
                        appendOutput("pkg: memasang " + arg + " lewat Linux (apk add " + apk + ")...\n");
                        runShell(prootCommand("apk update && apk add " + apk));
                    }
                } else if (Arrays.asList(PKG_UNAVAILABLE).contains(arg)) {
                    appendOutput(arg + " belum didukung di LinuxSHKing.\n");
                } else {
                    appendOutput("pkg: paket '" + arg + "' tidak ditemukan. Cari: pkg search " + arg + "\n");
                }
                break;
            case "remove":
            case "uninstall":
            case "rm":
                appendOutput("pkg: perintah bawaan tidak bisa dihapus.\n");
                break;
            case "update":
            case "upgrade":
                appendOutput("pkg: perintah bawaan ikut versi aplikasi. Perbarui lewat APK terbaru.\n");
                break;
            default:
                appendOutput("pkg: perintah bantuan\n"
                        + "  pkg list               daftar perintah yang tersedia\n"
                        + "  pkg search <kata>      cari perintah\n"
                        + "  pkg install <nama>     cek apakah sudah terpasang\n"
                        + "  pkg install <file.so>  pasang libmylib.so hasil build Termux\n"
                        + "  pkg remove <nama>      (perintah bawaan tidak bisa dihapus)\n");
        }
    }

    private File xcLibDir() {
        return new File(getFilesDir(), "xclib");
    }

    /** Tiga nama lib yang boleh dipasang lewat pkg (khusus com.linux.se). */
    private static final String[] XN_LIBS = {"libbootxn.so", "libadbxn.so", "libwindxn.so"};

    /** Salin lib (libbootxn/libadbxn/libwindxn) ke folder privat aplikasi, lalu muat. */
    private void pkgInstallLib(String raw) {
        String base = new File(raw).getName();
        if (!Arrays.asList(XN_LIBS).contains(base)) {
            appendOutput("pkg: hanya menerima libbootxn.so, libadbxn.so, libwindxn.so\n");
            return;
        }
        File src = resolve(raw);
        if (!requireStorage(src)) return;
        if (!src.isFile()) {
            appendOutput("pkg: berkas '" + raw + "' tidak ada\n");
            return;
        }
        if (!Xc.LOADED) {
            appendOutput("pkg: bridge native belum termuat (" + Xc.loadError + ")\n");
            return;
        }
        final File dir = xcLibDir();
        final File dst = new File(dir, base);
        runTool("pkg install", () -> {
            dir.mkdirs();
            try (InputStream in = new FileInputStream(src); OutputStream os = new FileOutputStream(dst)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
            }
            if (Xc.loadNamed(base, dst.getPath())) {
                Xc.NAMED.add(base);
                return "pkg: " + base + " dipasang. " + Xc.info(base) + "\n";
            }
            return "pkg: gagal memuat " + base + ": " + Xc.lastError() + "\n";
        });
    }

    /** Muat ulang lib bernama yang sudah dipasang (dipanggil saat perintah xn dipakai). */
    private void xnEnsure() {
        if (!Xc.LOADED) return;
        for (String name : XN_LIBS) {
            if (Xc.NAMED.contains(name)) continue;
            File f = new File(xcLibDir(), name);
            if (f.isFile() && Xc.loadNamed(name, f.getPath())) Xc.NAMED.add(name);
        }
    }

    /** xn status | xn info <bootxn|adbxn|windxn> */
    private void xnCommand(String[] args) {
        if (!Xc.LOADED) {
            appendOutput("xn: bridge native belum termuat (" + Xc.loadError + ")\n");
            return;
        }
        xnEnsure();
        String sub = args.length == 0 ? "status" : args[0];
        if (sub.equals("info")) {
            if (args.length < 2) {
                appendOutput("penggunaan: xn info <bootxn|adbxn|windxn>\n");
                return;
            }
            String key = "lib" + args[1].toLowerCase(Locale.ROOT) + ".so";
            if (!Arrays.asList(XN_LIBS).contains(key)) {
                appendOutput("xn: nama tidak dikenal. Pilih: bootxn, adbxn, windxn\n");
                return;
            }
            appendOutput(Xc.NAMED.contains(key) ? Xc.info(key) + "\n" : "xn: " + key + " belum dipasang (pkg install)\n");
            return;
        }
        if (!sub.equals("status")) {
            appendOutput("penggunaan: xn status | xn info <bootxn|adbxn|windxn>\n");
            return;
        }
        for (String name : XN_LIBS) {
            appendOutput(name + ": " + (Xc.NAMED.contains(name) ? Xc.info(name) : "belum dipasang") + "\n");
        }
    }

    /** Sumber lib yang dipakai xc: "pkg" (hasil pkg install), "APK" (ikut di dalam aplikasi), atau "bawaan". */
    private String xcSource = "bawaan";

    /** Muat lib: pkg install lebih dulu, lalu lib yang ikut di APK (jniLibs). */
    private void xcEnsureExternal() {
        if (!Xc.LOADED || Xc.external()) return;
        File pkgLib = new File(xcLibDir(), "libmylib.so");
        if (pkgLib.isFile() && Xc.loadFile(pkgLib.getPath())) {
            xcSource = "pkg";
            return;
        }
        File apkLib = new File(getApplicationInfo().nativeLibraryDir, "libmylib.so");
        if (apkLib.isFile() && Xc.loadFile(apkLib.getPath())) {
            xcSource = "APK";
        }
    }

    private static boolean isBundled(String name) {
        for (String[] r : PKG_BUNDLED) if (r[0].equals(name)) return true;
        return false;
    }

    // ===== npm: perintah bawaan (tanpa menjalankan file, karena Android memblokir exec di folder data) =====
    private void webCommand(String[] args) {
        if (args.length == 0) {
            appendOutput("pemakaian: web <url>\n");
            return;
        }
        String url = args[0];
        if (!url.matches("(?i)^(https?|file)://.*")) url = "https://" + url;
        WebViewActivity.open(this, url);
    }

    private void npmCommand(String[] args) {
        String sub = args.length == 0 ? "" : args[0];
        switch (sub) {
            case "":
            case "start":
            case "run":
            case "serve":
            case "index":
            case "dev":
                if (maneh == null) {
                    appendOutput("npm: server belum siap.\n");
                    return;
                }
                if (maneh.port() > 0) {
                    printNpmLink();
                    return;
                }
                appendOutput("Menjalankan server...\n");
                new Thread(() -> {
                    try {
                        maneh.start();
                        runOnUiThread(this::printNpmLink);
                    } catch (Throwable t) {
                        runOnUiThread(() -> appendOutput("npm: gagal menjalankan server: " + t + "\n"));
                    }
                }, "npm-start").start();
                break;
            case "stop":
                if (maneh == null || maneh.port() <= 0) {
                    appendOutput("npm: server memang belum jalan.\n");
                    return;
                }
                maneh.stop();
                appendOutput("Server dihentikan. Ketik npm start untuk menjalankan lagi.\n");
                break;
            case "install":
            case "i":
            case "ci":
                appendOutput("npm: tidak perlu install, file statis langsung jalan.\n");
                break;
            default:
                appendOutput("npm: perintah '" + sub + "' belum didukung. Coba: npm start\n");
        }
    }

    private void printNpmLink() {
        int port = maneh == null ? -1 : maneh.port();
        if (port <= 0) {
            appendOutput("npm: server gagal jalan. Tutup lalu buka lagi LinuxSHKing.\n");
            return;
        }
        appendOutput("Server jalan: http://localhost:" + port + "/\n");
        appendOutput("Folder: " + maneh.siteDir().getPath() + "\n");
        appendOutput("Ketik npm stop untuk berhenti. Refresh browser setelah ubah file.\n");
    }

    /** Saat folder dimasuki, ZIP di dalamnya langsung diekstrak (sekali per ZIP). */
    private void autoExtractHere(File dir) {
        new Thread(() -> {
            try {
                List<String> done = ManehHost.extractZipsIn(dir);
                if (!done.isEmpty()) {
                    runOnUiThread(() -> {
                        for (String d : done) appendOutput("ekstrak: " + d + "\n");
                    });
                }
            } catch (Throwable t) {
                System.err.println("auto-ekstrak: " + t);
            }
        }, "auto-extract").start();
    }

    // ===== Izin penyimpanan: wajib sebelum cd/ls/cp ke folder bersama (/sdcard) =====
    private boolean storageOk() {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        if (Build.VERSION.SDK_INT >= 23) {
            return checkSelfPermission(android.Manifest.permission.READ_EXTERNAL_STORAGE)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private boolean isShared(File f) {
        try {
            String p = f.getCanonicalPath();
            String ext = Environment.getExternalStorageDirectory().getCanonicalPath();
            return p.equals("/sdcard") || p.startsWith("/sdcard/")
                    || p.equals(ext) || p.startsWith(ext + "/") || p.startsWith("/storage/");
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    /** true bila semua path boleh diakses; jika tidak, beri tahu pengguna cara mengaktifkannya. */
    private boolean requireStorage(File... files) {
        for (File f : files) {
            if (f != null && isShared(f) && !storageOk()) {
                appendOutput("izin penyimpanan belum aktif. Ketik: izin, lalu aktifkan akses semua berkas.\n");
                return false;
            }
        }
        return true;
    }

    private void requestStorage() {
        if (storageOk()) {
            appendOutput("izin penyimpanan sudah aktif.\n");
            return;
        }
        storageWaiting = true;
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                appendOutput("Aktifkan \"Izinkan akses semua berkas\" untuk LinuxSHKing, lalu kembali ke terminal.\n");
                startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                        Uri.parse("package:" + getPackageName())));
            } else {
                requestPermissions(new String[]{
                        android.Manifest.permission.READ_EXTERNAL_STORAGE,
                        android.Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
            }
        } catch (ActivityNotFoundException e) {
            storageWaiting = false;
            appendOutput("izin: buka Pengaturan > Aplikasi > LinuxSHKing > Izin > Akses semua berkas.\n");
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (storageWaiting && storageOk()) {
            storageWaiting = false;
            appendOutput("izin penyimpanan aktif. Sekarang bisa cd dan cp ke /sdcard.\n");
        }
    }

    private void copyCommand(String[] rawArgs) {
        // opsi seperti -r diabaikan: folder selalu disalin rekursif
        List<String> al = new ArrayList<>();
        for (String a : rawArgs) if (!a.startsWith("-")) al.add(a);
        if (al.size() < 2) {
            appendOutput("penggunaan: cp <sumber> <tujuan>\n");
            return;
        }
        File src = resolve(al.get(0));
        File dst = resolve(al.get(1));
        if (!requireStorage(src, dst)) return;
        if (!src.exists()) {
            appendOutput("cp: " + al.get(0) + ": tidak ada file atau folder\n");
            return;
        }
        try {
            if (dst.isDirectory()) dst = new File(dst, src.getName());
            String sp = src.getCanonicalPath(), dp = dst.getCanonicalPath();
            if (sp.equals(dp)) {
                appendOutput("cp: '" + al.get(0) + "' dan tujuannya sama\n");
                return;
            }
            if (src.isDirectory() && dp.startsWith(sp + File.separator)) {
                appendOutput("cp: tidak bisa menyalin folder ke dalam dirinya sendiri\n");
                return;
            }
            copyRecursive(src, dst);
            appendOutput("cp: " + al.get(0) + " -> " + dst.getPath() + "\n");
        } catch (IOException | RuntimeException e) {
            appendOutput("cp: gagal - " + e.getMessage() + "\n");
        }
    }

    private void copyRecursive(File s, File d) throws IOException {
        if (s.isDirectory()) {
            d.mkdirs();
            File[] children = s.listFiles();
            if (children != null) {
                for (File c : children) copyRecursive(c, new File(d, c.getName()));
            }
        } else {
            File parent = d.getParentFile();
            if (parent != null) parent.mkdirs();
            try (InputStream in = new FileInputStream(s);
                 FileOutputStream out = new FileOutputStream(d)) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            }
        }
    }

    // ===== Downloader (wget / curl) =====
    private String normUrl(String u) {
        return (u.startsWith("http://") || u.startsWith("https://")) ? u : "https://" + u;
    }

    private void downloadCommand(String[] args) {
        if (args.length == 0) {
            appendOutput("penggunaan: wget <url> [nama_file]\n");
            return;
        }
        if (busy) {
            appendOutput(t("busy") + "\n");
            return;
        }
        final String url = normUrl(args[0]);
        String name;
        if (args.length > 1) {
            name = args[1];
        } else {
            String path = url.replaceAll("[?#].*$", "");
            name = path.substring(path.lastIndexOf('/') + 1);
            if (name.isEmpty() || name.contains(":")) name = "index.html";
        }
        if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) {
            appendOutput("wget: izin akses semua file belum aktif. Aktifkan di pengaturan lalu ulangi.\n");
            Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.parse("package:" + getPackageName()));
            startActivity(i);
            return;
        }
        // Default: simpan ke /sdcard/Download (kecuali nama berisi path)
        final File dst = name.contains("/")
                ? resolve(name)
                : new File(new File(Environment.getExternalStorageDirectory(), "Download"), name);
        busy = true;
        appendOutput("wget: " + url + "\n");
        new Thread(() -> {
            String msg;
            try {
                long total = downloadTo(url, dst);
                msg = "tersimpan: " + dst.getPath() + " (" + humanSize(total) + ")\n";
            } catch (Throwable e) {
                msg = "wget: gagal - " + e.getMessage() + "\n";
            }
            final String m = msg;
            ui.post(() -> {
                busy = false;
                appendOutput(m);
            });
        }).start();
    }

    private long downloadTo(String url, File dst) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        try {
            int code = c.getResponseCode();
            if (code >= 400) throw new IOException("HTTP " + code);
            long total = c.getContentLengthLong();
            File parent = dst.getParentFile();
            if (parent != null) parent.mkdirs();
            long done = 0;
            long next = 256 * 1024;
            try (InputStream in = c.getInputStream();
                 FileOutputStream out = new FileOutputStream(dst)) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    done += n;
                    if (done >= next) {
                        next += 256 * 1024;
                        final String prog = "  " + humanSize(done)
                                + (total > 0 ? " / " + humanSize(total) : "") + "\n";
                        ui.post(() -> appendOutput(prog));
                    }
                }
            }
            return done;
        } finally {
            c.disconnect();
        }
    }

    private void curlCommand(String[] args) {
        if (args.length == 0) {
            appendOutput("penggunaan: curl <url>\n");
            return;
        }
        if (busy) {
            appendOutput(t("busy") + "\n");
            return;
        }
        final String url = normUrl(args[0]);
        busy = true;
        new Thread(() -> {
            String out;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(true);
                c.setConnectTimeout(20000);
                c.setReadTimeout(60000);
                try {
                    int code = c.getResponseCode();
                    if (code >= 400) throw new IOException("HTTP " + code);
                    String body = new String(readAll(c.getInputStream()), StandardCharsets.UTF_8);
                    if (body.length() > 20000) body = body.substring(0, 20000) + "\n...(dipotong)";
                    out = body + "\n";
                } finally {
                    c.disconnect();
                }
            } catch (Throwable e) {
                out = "curl: gagal - " + e.getMessage() + "\n";
            }
            final String result = out;
            ui.post(() -> {
                busy = false;
                appendOutput(result);
            });
        }).start();
    }

    // ===== Perintah tambahan (mv, touch, echo, head, tail, grep, wc, find, unzip, tar, gzip) =====
    private interface ToolJob {
        String run() throws Exception;
    }

    private void runTool(final String label, final ToolJob job) {
        if (busy) {
            appendOutput(t("busy") + "\n");
            return;
        }
        busy = true;
        new Thread(() -> {
            String out;
            try {
                out = job.run();
            } catch (Throwable e) {
                out = label + ": gagal - " + e.getMessage() + "\n";
            }
            final String result = out;
            ui.post(() -> {
                busy = false;
                if (result != null && !result.isEmpty()) appendOutput(result);
            });
        }).start();
    }

    /** rm [-r] <file_atau_folder>...  -- folder hanya dihapus dengan -r. Folder home & sistem dilindungi. */
    private void rmCommand(String[] args) {
        boolean recursive = false, force = false;
        List<String> targets = new ArrayList<>();
        for (int i = 1; i < args.length; i++) {
            String a = args[i];
            if (a.startsWith("-") && a.length() > 1) {
                if (a.indexOf('r') >= 0 || a.indexOf('R') >= 0) recursive = true;
                if (a.indexOf('f') >= 0) force = true;
            } else {
                targets.add(a);
            }
        }
        if (targets.isEmpty()) {
            appendOutput("penggunaan: rm [-r] <file_atau_folder>...\n");
            return;
        }
        final List<File> toDelete = new ArrayList<>();
        try {
            String home = homeDir.getCanonicalPath();
            for (String t : targets) {
                File f = resolve(t);
                if (!f.exists()) {
                    if (!force) appendOutput("rm: " + t + ": tidak ada file atau folder\n");
                    continue;
                }
                if (!requireStorage(f)) return;
                String fp = f.getCanonicalPath();
                if (fp.equals("/") || home.equals(fp) || home.startsWith(fp + File.separator)) {
                    appendOutput("rm: '" + t + "' tidak boleh dihapus (folder home/sistem)\n");
                    continue;
                }
                if (f.isDirectory() && !recursive) {
                    appendOutput("rm: " + t + ": ini folder, pakai rm -r " + t + "\n");
                    continue;
                }
                toDelete.add(f);
            }
        } catch (IOException e) {
            appendOutput("rm: gagal - " + e.getMessage() + "\n");
            return;
        }
        if (toDelete.isEmpty()) return;
        // kalau folder aktif ikut terhapus, pindah ke folder induknya dulu
        try {
            String cp = cwd.getCanonicalPath();
            for (File f : toDelete) {
                String fp = f.getCanonicalPath();
                if (cp.equals(fp) || cp.startsWith(fp + File.separator)) {
                    cwd = f.getCanonicalFile().getParentFile();
                    saveCwd();
                    break;
                }
            }
        } catch (IOException ignored) {
        }
        final boolean rec = recursive;
        runTool("rm", () -> Tools.removeAll(toDelete, rec));
    }

    private void toolCommand(String name, String rest, final String[] args) {
        switch (name) {
            case "rm": {
                rmCommand(args);
                break;
            }
            case "mv": {
                if (args.length < 3) { appendOutput("penggunaan: mv <sumber> <tujuan>\n"); return; }
                final File src = resolve(args[1]), dst = resolve(args[2]);
                runTool("mv", () -> Tools.mv(src, dst));
                break;
            }
            case "touch": {
                if (args.length < 2) { appendOutput("penggunaan: touch <file>\n"); return; }
                final File f = resolve(args[1]);
                runTool("touch", () -> Tools.touch(f));
                break;
            }
            case "echo": {
                String text = rest;
                int r = text.indexOf(" > ");
                if (r >= 0) {
                    final String body = unquote(text.substring(0, r).trim());
                    final File target = resolve(text.substring(r + 3).trim());
                    runTool("echo", () -> Tools.echoTo(body, target));
                } else {
                    appendOutput(unquote(text) + "\n");
                }
                break;
            }
            case "head":
            case "tail": {
                int n = 10;
                String file = null;
                for (int i = 1; i < args.length; i++) {
                    if (args[i].equals("-n") && i + 1 < args.length) {
                        try { n = Integer.parseInt(args[++i]); } catch (NumberFormatException ignored) { }
                    } else if (!args[i].startsWith("-")) {
                        file = args[i];
                    }
                }
                if (file == null) { appendOutput("penggunaan: " + name + " [-n N] <file>\n"); return; }
                final File f = resolve(file);
                final int lines = n;
                final boolean fromEnd = name.equals("tail");
                runTool(name, () -> Tools.head(f, lines, fromEnd));
                break;
            }
            case "grep": {
                boolean ic = false, inv = false;
                String pat = null;
                List<File> files = new ArrayList<>();
                for (int i = 1; i < args.length; i++) {
                    String a = args[i];
                    if (a.equals("-i")) ic = true;
                    else if (a.equals("-v")) inv = true;
                    else if (pat == null) pat = a;
                    else files.add(resolve(a));
                }
                if (pat == null || files.isEmpty()) {
                    appendOutput("penggunaan: grep [-i] [-v] <pola> <file...>\n");
                    return;
                }
                final String fp = pat;
                final boolean fic = ic, finv = inv;
                final List<File> ff = files;
                runTool("grep", () -> Tools.grep(fp, fic, finv, ff));
                break;
            }
            case "wc": {
                boolean linesOnly = false;
                String file = null;
                for (int i = 1; i < args.length; i++) {
                    if (args[i].equals("-l")) linesOnly = true;
                    else file = args[i];
                }
                if (file == null) { appendOutput("penggunaan: wc [-l] <file>\n"); return; }
                final File f = resolve(file);
                final boolean lo = linesOnly;
                runTool("wc", () -> Tools.wc(f, lo));
                break;
            }
            case "find": {
                String dir = ".";
                String pat = null;
                for (int i = 1; i < args.length; i++) {
                    if (args[i].equals("-name") && i + 1 < args.length) pat = args[++i];
                    else if (!args[i].startsWith("-")) dir = args[i];
                }
                final File d = resolve(dir);
                final String fp = pat;
                runTool("find", () -> Tools.find(d, fp));
                break;
            }
            case "unzip": {
                if (args.length < 2) { appendOutput("penggunaan: unzip <file.zip> [-d folder]\n"); return; }
                File dest = cwd;
                String zip = null;
                for (int i = 1; i < args.length; i++) {
                    if (args[i].equals("-d") && i + 1 < args.length) dest = resolve(args[++i]);
                    else zip = args[i];
                }
                if (zip == null) { appendOutput("penggunaan: unzip <file.zip> [-d folder]\n"); return; }
                final File z = resolve(zip);
                final File d = dest;
                runTool("unzip", () -> Tools.unzip(z, d));
                break;
            }
            case "gzip": {
                if (args.length < 2) { appendOutput("penggunaan: gzip <file>\n"); return; }
                final File f = resolve(args[1]);
                runTool("gzip", () -> Tools.gzip(f));
                break;
            }
            case "gunzip": {
                if (args.length < 2) { appendOutput("penggunaan: gunzip <file.gz>\n"); return; }
                final File f = resolve(args[1]);
                runTool("gunzip", () -> Tools.gunzip(f));
                break;
            }
            case "tar": {
                if (args.length < 2) {
                    appendOutput("penggunaan: tar -czf <arsip.tar.gz> <file...>  |  tar -xzf <arsip> [-C folder]\n");
                    return;
                }
                String flags = args[1].startsWith("-") ? args[1].substring(1) : args[1];
                boolean create = flags.indexOf('c') >= 0;
                boolean extract = flags.indexOf('x') >= 0;
                boolean gz = flags.indexOf('z') >= 0;
                boolean useF = flags.indexOf('f') >= 0;
                File chdir = cwd;
                String archive = null;
                List<String> restArgs = new ArrayList<>();
                int i = 2;
                if (useF && i < args.length) archive = args[i++];
                for (; i < args.length; i++) {
                    if (args[i].equals("-C") && i + 1 < args.length) chdir = resolve(args[++i]);
                    else restArgs.add(args[i]);
                }
                if (archive == null) { appendOutput("tar: butuh -f <arsip>\n"); return; }
                final File arc = resolve(archive);
                final File base = chdir;
                if (extract) {
                    runTool("tar", () -> Tools.tarExtract(arc, base));
                } else if (create) {
                    if (restArgs.isEmpty()) { appendOutput("tar: tidak ada file untuk diarsipkan\n"); return; }
                    final List<File> inputs = new ArrayList<>();
                    final List<String> names = new ArrayList<>();
                    for (String r : restArgs) {
                        inputs.add(resolve(r));
                        names.add(r.replace("\\", "/"));
                    }
                    final boolean fgz = gz;
                    runTool("tar", () -> Tools.tarCreate(arc, inputs, names, fgz));
                } else {
                    appendOutput("tar: pilih -c (buat), -x (ekstrak)\n");
                }
                break;
            }
            default:
                break;
        }
    }

    private String unquote(String s) {
        if (s.length() >= 2) {
            char a = s.charAt(0), b = s.charAt(s.length() - 1);
            if ((a == '"' && b == '"') || (a == '\'' && b == '\'')) return s.substring(1, s.length() - 1);
        }
        return s;
    }
}
