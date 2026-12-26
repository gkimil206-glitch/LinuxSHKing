package com.linux.se;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * File Manager dan Sampah (native Java, tanpa HTML).
 * Normal: buka folder, tekan lama untuk memindahkan ke Sampah.
 * Sampah: lihat isi, tekan lama untuk hapus permanen, tombol Kosongkan.
 */
public class FileManagerActivity extends Activity {

    public static final String EXTRA_PATH = "path";
    public static final String EXTRA_TRASH = "trash";

    private File current;
    private File rootDir;
    private boolean trashMode;
    private File trashDir;

    private TextView title;
    private ListView list;
    private ArrayAdapter<String> adapter;
    private List<File> items = new ArrayList<>();
    private ImageButton btnUp;

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        trashMode = getIntent().getBooleanExtra(EXTRA_TRASH, false);
        File home = new File(getFilesDir(), "home");
        home.mkdirs();
        rootDir = home;
        trashDir = new File(home, ".local/share/Trash");
        trashDir.mkdirs();
        String p = getIntent().getStringExtra(EXTRA_PATH);
        current = (p != null) ? new File(p) : home;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#1E1E1E"));

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(8), dp(8), dp(8), dp(8));
        bar.setBackgroundColor(Color.parseColor("#2A2A2A"));

        btnUp = new ImageButton(this);
        btnUp.setImageResource(R.drawable.nav_back);
        btnUp.setBackgroundColor(Color.TRANSPARENT);
        btnUp.setOnClickListener(v -> goUp());
        bar.addView(btnUp, new LinearLayout.LayoutParams(dp(44), dp(44)));

        title = new TextView(this);
        title.setTextColor(Color.WHITE);
        title.setTextSize(15);
        title.setPadding(dp(8), 0, dp(8), 0);
        bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        if (trashMode) {
            TextView empty = new TextView(this);
            empty.setText("Kosongkan");
            empty.setTextColor(Color.parseColor("#FF8C28"));
            empty.setTextSize(14);
            empty.setPadding(dp(12), dp(10), dp(12), dp(10));
            empty.setOnClickListener(v -> confirmEmptyTrash());
            bar.addView(empty);
        }
        root.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        list = new ListView(this);
        list.setBackgroundColor(Color.parseColor("#1E1E1E"));
        adapter = new ArrayAdapter<String>(this, android.R.layout.simple_list_item_1, new ArrayList<String>()) {
            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                TextView tv = (TextView) super.getView(position, convertView, parent);
                tv.setTextColor(Color.WHITE);
                tv.setPadding(dp(16), dp(14), dp(16), dp(14));
                tv.setTextSize(15);
                return tv;
            }
        };
        list.setAdapter(adapter);
        list.setOnItemClickListener((AdapterView<?> parent, View v, int pos, long id) -> onItem(items.get(pos)));
        list.setOnItemLongClickListener((AdapterView<?> parent, View v, int pos, long id) -> {
            onLong(items.get(pos));
            return true;
        });
        root.addView(list, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(root);
        reload();
    }

    private void reload() {
        title.setText(trashMode ? "Sampah" : pretty(current));
        btnUp.setVisibility(canGoUp() ? View.VISIBLE : View.INVISIBLE);
        File[] listing = current.listFiles();
        items = new ArrayList<>();
        if (listing != null) items.addAll(Arrays.asList(listing));
        Collections.sort(items, new Comparator<File>() {
            @Override
            public int compare(File a, File b) {
                if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
                return a.getName().compareToIgnoreCase(b.getName());
            }
        });
        adapter.clear();
        for (File f : items) {
            adapter.add(f.isDirectory() ? f.getName() + "/" : f.getName());
        }
        if (items.isEmpty()) adapter.add(trashMode ? "Sampah kosong" : "Folder kosong");
        adapter.notifyDataSetChanged();
        list.setEnabled(!items.isEmpty());
    }

    private boolean canGoUp() {
        if (trashMode) return false;
        return !current.getAbsolutePath().equals(rootDir.getAbsolutePath());
    }

    private void goUp() {
        if (!canGoUp()) return;
        File parent = current.getParentFile();
        if (parent == null) return;
        current = parent;
        reload();
    }

    private String pretty(File f) {
        String abs = f.getAbsolutePath();
        String rootAbs = rootDir.getAbsolutePath();
        if (abs.equals(rootAbs)) return "Rumah";
        if (abs.startsWith(rootAbs + "/")) return "Rumah" + abs.substring(rootAbs.length());
        return abs;
    }

    private void onItem(File f) {
        if (f.isDirectory()) {
            current = f;
            trashMode = trashMode && f.getAbsolutePath().startsWith(trashDir.getAbsolutePath());
            reload();
        } else {
            Toast.makeText(this, f.getName() + " · " + f.length() + " byte", Toast.LENGTH_SHORT).show();
        }
    }

    private void onLong(final File f) {
        if (trashMode) {
            new AlertDialog.Builder(this)
                    .setMessage("Hapus permanen \"" + f.getName() + "\"?")
                    .setPositiveButton("Hapus", (d, w) -> {
                        deleteRecursive(f);
                        reload();
                    })
                    .setNegativeButton("Batal", null)
                    .show();
        } else {
            new AlertDialog.Builder(this)
                    .setMessage("Pindahkan \"" + f.getName() + "\" ke Sampah?")
                    .setPositiveButton("Pindahkan", (d, w) -> {
                        File dest = new File(trashDir, f.getName());
                        if (dest.exists()) dest = new File(trashDir, System.currentTimeMillis() + "_" + f.getName());
                        if (f.renameTo(dest)) {
                            Toast.makeText(this, "Dipindahkan ke Sampah", Toast.LENGTH_SHORT).show();
                        } else {
                            Toast.makeText(this, "Gagal memindahkan: " + f.getName(), Toast.LENGTH_LONG).show();
                        }
                        reload();
                    })
                    .setNegativeButton("Batal", null)
                    .show();
        }
    }

    private void confirmEmptyTrash() {
        new AlertDialog.Builder(this)
                .setMessage("Kosongkan Sampah? Semua item akan dihapus permanen.")
                .setPositiveButton("Kosongkan", (d, w) -> {
                    File[] all = trashDir.listFiles();
                    if (all != null) for (File f : all) deleteRecursive(f);
                    current = trashDir;
                    reload();
                })
                .setNegativeButton("Batal", null)
                .show();
    }

    private void deleteRecursive(File f) {
        if (f.isDirectory()) {
            File[] kids = f.listFiles();
            if (kids != null) for (File k : kids) deleteRecursive(k);
        }
        f.delete();
    }

    @Override
    public void onBackPressed() {
        if (canGoUp()) goUp();
        else super.onBackPressed();
    }
}
