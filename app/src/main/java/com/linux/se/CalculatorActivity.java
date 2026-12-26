package com.linux.se;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.GridLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;

/** Kalkulator native (Java). Mendukung + - * / dengan urutan operasi yang benar. */
public class CalculatorActivity extends Activity {

    private final StringBuilder input = new StringBuilder();
    private TextView display;

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#1E1E1E"));
        root.setPadding(dp(12), dp(12), dp(12), dp(12));

        display = new TextView(this);
        display.setTextColor(Color.WHITE);
        display.setTextSize(36);
        display.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        display.setPadding(dp(8), dp(16), dp(8), dp(16));
        display.setText("0");
        root.addView(display, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(110)));

        GridLayout grid = new GridLayout(this);
        grid.setColumnCount(4);
        String[][] rows = {
                {"C", "/", "*", "<"},
                {"7", "8", "9", "-"},
                {"4", "5", "6", "+"},
                {"1", "2", "3", "="},
                {"0", ".", "", ""}
        };
        for (String[] row : rows) {
            for (final String key : row) {
                if (key.isEmpty()) {
                    grid.addView(new View(this), cellParams());
                    continue;
                }
                Button b = new Button(this);
                b.setText(key.equals("<") ? "DEL" : key);
                b.setTextSize(20);
                b.setAllCaps(false);
                boolean op = "/*-+=".contains(key);
                b.setTextColor(Color.WHITE);
                b.setBackgroundColor(op ? Color.parseColor("#FF8C28") : Color.parseColor("#2E2E2E"));
                b.setOnClickListener(v -> press(key));
                grid.addView(b, cellParams());
            }
        }
        root.addView(grid, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
    }

    private GridLayout.LayoutParams cellParams() {
        GridLayout.LayoutParams lp = new GridLayout.LayoutParams();
        lp.width = 0;
        lp.height = 0;
        lp.columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f);
        lp.rowSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f);
        lp.setMargins(dp(3), dp(3), dp(3), dp(3));
        return lp;
    }

    private void press(String key) {
        switch (key) {
            case "C":
                input.setLength(0);
                break;
            case "<":
                if (input.length() > 0) input.setLength(input.length() - 1);
                break;
            case "=":
                evaluate();
                return;
            case "+": case "-": case "*": case "/":
                if (input.length() == 0) return;
                if ("+-*/".indexOf(input.charAt(input.length() - 1)) >= 0) {
                    input.setCharAt(input.length() - 1, key.charAt(0));
                } else {
                    input.append(key);
                }
                break;
            default:
                input.append(key);
        }
        display.setText(input.length() == 0 ? "0" : input.toString());
    }

    private void evaluate() {
        if (input.length() == 0) return;
        try {
            double v = calc(input.toString());
            String out = (v == Math.rint(v) && !Double.isInfinite(v)) ? String.valueOf((long) v) : String.valueOf(v);
            input.setLength(0);
            input.append(out);
            display.setText(out);
        } catch (Exception e) {
            input.setLength(0);
            display.setText("Error");
            Toast.makeText(this, "Ekspresi tidak valid", Toast.LENGTH_SHORT).show();
        }
    }

    /** Evaluator sederhana: angka dan + - * /, dengan * dan / lebih dulu. */
    static double calc(String s) {
        List<String> tokens = new ArrayList<>();
        StringBuilder num = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if ("+-*/".indexOf(c) >= 0 && !(c == '-' && num.length() == 0 && tokens.isEmpty())) {
                if (num.length() == 0) throw new IllegalArgumentException("operator berurutan");
                tokens.add(num.toString());
                num.setLength(0);
                tokens.add(String.valueOf(c));
            } else {
                num.append(c);
            }
        }
        if (num.length() == 0) throw new IllegalArgumentException("ekspresi belum lengkap");
        tokens.add(num.toString());

        // tahap 1: * dan /
        List<String> pass1 = new ArrayList<>();
        for (int i = 0; i < tokens.size(); i++) {
            String t = tokens.get(i);
            if (t.equals("*") || t.equals("/")) {
                double left = Double.parseDouble(pass1.remove(pass1.size() - 1));
                double right = Double.parseDouble(tokens.get(++i));
                if (t.equals("/") && right == 0) throw new ArithmeticException("bagi nol");
                pass1.add(String.valueOf(t.equals("*") ? left * right : left / right));
            } else {
                pass1.add(t);
            }
        }
        // tahap 2: + dan -
        double result = Double.parseDouble(pass1.get(0));
        for (int i = 1; i < pass1.size(); i += 2) {
            double v = Double.parseDouble(pass1.get(i + 1));
            result = pass1.get(i).equals("+") ? result + v : result - v;
        }
        return result;
    }
}
