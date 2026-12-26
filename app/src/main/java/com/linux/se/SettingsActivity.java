package com.linux.se;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public class SettingsActivity extends Activity {

    private SharedPreferences p;
    private LinearLayout list;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.RED);
        p = SessionNotifier.prefs(this);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#121212"));

        TextView bar = new TextView(this);
        bar.setText(s("settings"));
        bar.setTextColor(Color.WHITE);
        bar.setTypeface(Typeface.DEFAULT_BOLD);
        bar.setTextSize(20f);
        bar.setBackgroundColor(Color.RED);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(20), dp(16), dp(20), dp(16));
        root.addView(bar, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        ScrollView sv = new ScrollView(this);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        sv.addView(list);
        root.addView(sv, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(root);
        render();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private String lang() {
        return p.getString("lang", "id");
    }

    private String s(String key) {
        String l = lang();
        boolean id = l.equals("id");
        boolean fr = l.equals("fr");
        switch (key) {
            case "settings":
                return id ? "Pengaturan" : fr ? "Paramètres" : "Settings";
            case "language":
                return id ? "Bahasa" : fr ? "Langue" : "Language";
            case "language_sub":
                return id ? "Indonesia" : fr ? "Français" : "English";
            case "notif":
                return id ? "Notifikasi sesi" : fr ? "Notification de session" : "Session notification";
            case "notif_on":
                return id ? "Aktif - tampil di bilah notifikasi" : fr ? "Activée - affichée dans la barre" : "On - shown in notification bar";
            case "notif_off":
                return id ? "Nonaktif" : fr ? "Désactivée" : "Off";
            case "about":
                return id ? "Tentang" : fr ? "À propos" : "About";
            case "about_sub":
                return "LinuxSHKing";
            case "pick_lang":
                return id ? "Pilih bahasa" : fr ? "Choisir la langue" : "Choose language";
            case "about_msg":
                return fr ? "(c) 2017 LinuxSHKing. Tous droits r\u00e9serv\u00e9s."
                        : id ? "(c) 2017 LinuxSHKing. Hak Cipta Dilindungi."
                        : "(c) 2017 LinuxSHKing. All rights reserved.";
            default:
                return key;
        }
    }

    private void addItem(String title, String sub, View.OnClickListener click) {
        LinearLayout item = new LinearLayout(this);
        item.setOrientation(LinearLayout.VERTICAL);
        item.setPadding(dp(20), dp(16), dp(20), dp(16));
        item.setOnClickListener(click);

        TextView t = new TextView(this);
        t.setText(title);
        t.setTextColor(Color.WHITE);
        t.setTextSize(17f);
        item.addView(t);

        TextView st = new TextView(this);
        st.setText(sub);
        st.setTextColor(Color.parseColor("#AAAAAA"));
        st.setTextSize(13f);
        item.addView(st);

        list.addView(item, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
    }

    private void render() {
        list.removeAllViews();
        addItem(s("language"), s("language_sub"), v -> showLangDialog());
        boolean on = SessionNotifier.enabled(this);
        addItem(s("notif"), on ? s("notif_on") : s("notif_off"), v -> toggleNotif());
        addItem(s("about"), s("about_sub"), v -> showAbout());
    }

    private void showLangDialog() {
        final String[] codes = {"id", "en", "fr"};
        final String[] names = {"Bahasa Indonesia", "English", "Fran\u00e7ais"};
        new AlertDialog.Builder(this)
                .setTitle(s("pick_lang"))
                .setItems(names, (d, which) -> {
                    p.edit().putString("lang", codes[which]).apply();
                    SessionNotifier.show(this);
                    render();
                })
                .show();
    }

    private void toggleNotif() {
        boolean now = !SessionNotifier.enabled(this);
        p.edit().putBoolean("notif", now).apply();
        if (now) {
            SessionNotifier.requestPermission(this);
            SessionNotifier.show(this);
        } else {
            SessionNotifier.cancel(this);
        }
        render();
    }

    private void showAbout() {
        new AlertDialog.Builder(this)
                .setTitle(s("about"))
                .setMessage(s("about_msg"))
                .setPositiveButton("OK", null)
                .show();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == SessionNotifier.REQ_NOTIF) SessionNotifier.show(this);
    }
}
