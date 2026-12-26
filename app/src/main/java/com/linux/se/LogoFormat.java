package com.linux.se;

/**
 * Menyiapkan teks logo ASCII untuk ditampilkan.
 * Yang dihapus hanya indentasi bersama (kolom kiri terjauh), bukan spasi di tiap baris.
 * Dengan begitu posisi relatif antar baris tetap, jadi bentuk logo tetap lurus.
 */
final class LogoFormat {
    private LogoFormat() {
    }

    static String format(String raw) {
        String text = raw.replace("\r", "").replace("\t", "    ");
        String[] lines = text.split("\n", -1);
        int minIndent = Integer.MAX_VALUE;
        for (String l : lines) {
            if (l.trim().isEmpty()) continue;
            int ind = 0;
            while (ind < l.length() && l.charAt(ind) == ' ') ind++;
            minIndent = Math.min(minIndent, ind);
        }
        if (minIndent == Integer.MAX_VALUE) minIndent = 0;

        StringBuilder sb = new StringBuilder();
        for (String l : lines) {
            String t = rtrim(l);
            if (t.trim().isEmpty()) {
                sb.append('\n');
                continue;
            }
            sb.append(t.length() >= minIndent ? t.substring(minIndent) : t.trim()).append('\n');
        }
        // buang baris kosong di awal dan akhir, lalu beri satu baris kosong di bawah
        String out = sb.toString().replaceAll("^(\\s*\\n)+", "").replaceAll("\\s+$", "");
        return out + "\n\n";
    }

    private static String rtrim(String s) {
        int end = s.length();
        while (end > 0 && s.charAt(end - 1) == ' ') end--;
        return s.substring(0, end);
    }
}
