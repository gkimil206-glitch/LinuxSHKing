package ru.inostudios.droiddesk;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.MotionEvent;
import android.view.PointerIcon;
import android.view.View;

import java.util.Locale;

/**
 * Lapisan kontrol penuh di atas WebView. Semua sentuhan jari dan input trackpad/mouse
 * ditangkap di sini lalu diterjemahkan menjadi gerak, klik, seret, dan gulir kursor virtual
 * lewat window.__pad (10-cursor.js). Selama lapisan ini aktif, WebView tidak menerima sentuhan
 * langsung, sehingga tidak ada tombol yang bisa ditekan tanpa lewat kursor.
 *
 * Gestur: 1 jari geser = gerak · tap = klik · tap 2x = klik ganda · tahan = seret ·
 * tap lalu geser = seret · 2 jari geser = gulir · tap 2 jari = klik kanan ·
 * 3 jari geser atas/bawah = ringkasan, kiri/kanan = ganti jendela.
 */
final class TrackPad extends View {

    interface Sink {
        void js(String code);
        void haptic();
    }

    private static final int NONE = 0, ONE = 1, TWO = 2, THREE = 3, IGNORE = 4;
    private static final long HOLD_MS = 380, TAP_MS = 260, DBL_MS = 330, TWO_TAP_MS = 320;
    private static final String P = "window.__pad&&__pad.";

    private final Sink sink;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final float d;

    private int mode = NONE;
    private long downT;
    private float lastX, lastY, travel;
    private boolean moving, dragging, dbl, scrolled, fired;
    private float cx, cy, startCx, startCy;
    private long lastTapT;
    private float lastTapX, lastTapY;

    private float accDx, accDy, accWx, accWy;
    private boolean flushQueued;
    private long lastFlush;

    private float hoverX = Float.NaN, hoverY = Float.NaN;
    private int buttons;

    /* kursor panah yang digambar di sini saat kursor virtual berada di atas WebView browser */
    private boolean natOn;
    private float natX, natY, natSize, natHx, natHy;
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint edge = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path arrow = new Path();

    private final Runnable hold = () -> {
        if (mode == ONE && !moving && !dragging) startDrag();
    };
    private final Runnable flushRunnable = () -> {
        flushQueued = false;
        flushNow();
    };

    TrackPad(Context c, Sink sink) {
        super(c);
        this.sink = sink;
        this.d = c.getResources().getDisplayMetrics().density;
        setFocusable(false);
        setFocusableInTouchMode(false);
        setClickable(false);
        setLongClickable(false);
        setWillNotDraw(false);
        fill.setColor(0xFF1A1A1A);
        fill.setStyle(Paint.Style.FILL);
        edge.setColor(0xFFFFFFFF);
        edge.setStyle(Paint.Style.STROKE);
        edge.setStrokeJoin(Paint.Join.ROUND);
        if (Build.VERSION.SDK_INT >= 24) {
            setPointerIcon(PointerIcon.getSystemIcon(c, PointerIcon.TYPE_NULL));
        }
    }

    void setNativeCursor(boolean on, float x, float y, float size, float hx, float hy) {
        natOn = on;
        natX = x;
        natY = y;
        natSize = size;
        natHx = hx;
        natHy = hy;
        invalidate();
    }

    @Override
    protected void onDraw(Canvas c) {
        if (!natOn) return;
        /* panah default.svg (kisi 24x24, titik tumpu 4,1.5) */
        float k = natSize / 24f;
        arrow.reset();
        arrow.moveTo(3.99f, 14.14f);
        arrow.lineTo(3.99f, 1.99f);
        arrow.lineTo(12.34f, 10.72f);
        arrow.lineTo(9.41f, 12.2f);
        arrow.lineTo(10.1f, 16.07f);
        arrow.lineTo(9.31f, 16.41f);
        arrow.lineTo(7.13f, 13.21f);
        arrow.close();
        int n = c.save();
        c.translate(natX - natHx, natY - natHy);
        c.scale(k, k);
        edge.setStrokeWidth(1.6f);
        c.drawPath(arrow, edge);
        c.drawPath(arrow, fill);
        c.restoreToCount(n);
    }

    /* ---------- sentuhan jari ---------- */

    @Override
    public boolean onTouchEvent(MotionEvent ev) {
        final long now = ev.getEventTime();
        switch (ev.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                beginOne(ev, now);
                break;
            case MotionEvent.ACTION_POINTER_DOWN:
                if (ev.getPointerCount() == 2) beginTwo(ev, now);
                else if (ev.getPointerCount() == 3) beginThree(ev);
                else mode = IGNORE;
                break;
            case MotionEvent.ACTION_MOVE:
                onMove(ev);
                break;
            case MotionEvent.ACTION_POINTER_UP:
                if (mode == TWO && !scrolled && travel < 12 * d && now - downT < TWO_TAP_MS) {
                    send(P + "right()");
                }
                if (mode == TWO || mode == THREE) mode = IGNORE;
                break;
            case MotionEvent.ACTION_UP:
                endAll(now);
                break;
            case MotionEvent.ACTION_CANCEL:
                cancelAll();
                break;
            default:
                break;
        }
        return true;
    }

    private void beginOne(MotionEvent ev, long now) {
        mode = ONE;
        downT = now;
        lastX = ev.getX(0);
        lastY = ev.getY(0);
        travel = 0;
        moving = dragging = scrolled = false;
        dbl = now - lastTapT < DBL_MS && Math.hypot(lastX - lastTapX, lastY - lastTapY) < 40 * d;
        ui.removeCallbacks(hold);
        if (!dbl) ui.postDelayed(hold, HOLD_MS);
    }

    private void beginTwo(MotionEvent ev, long now) {
        ui.removeCallbacks(hold);
        if (dragging) {
            dragging = false;
            send(P + "up()");
        }
        mode = TWO;
        downT = now;
        travel = 0;
        scrolled = false;
        cx = centroidX(ev);
        cy = centroidY(ev);
    }

    private void beginThree(MotionEvent ev) {
        ui.removeCallbacks(hold);
        if (dragging) {
            dragging = false;
            send(P + "up()");
        }
        mode = THREE;
        fired = false;
        startCx = cx = centroidX(ev);
        startCy = cy = centroidY(ev);
    }

    private void onMove(MotionEvent ev) {
        if (mode == ONE) {
            float x = ev.getX(0), y = ev.getY(0);
            float dx = x - lastX, dy = y - lastY;
            lastX = x;
            lastY = y;
            travel += Math.abs(dx) + Math.abs(dy);
            if (!moving) {
                if (travel < 7 * d) return;
                moving = true;
                ui.removeCallbacks(hold);
                if (dbl) startDrag();
            }
            queueMove(dx, dy);
        } else if (mode == TWO) {
            float nx = centroidX(ev), ny = centroidY(ev);
            float dx = nx - cx, dy = ny - cy;
            cx = nx;
            cy = ny;
            travel += Math.abs(dx) + Math.abs(dy);
            if (!scrolled && travel > 12 * d) scrolled = true;
            if (dx != 0 || dy != 0) queueWheel(-dx * 2.2f, -dy * 2.4f);
        } else if (mode == THREE && !fired) {
            float dx = centroidX(ev) - startCx, dy = centroidY(ev) - startCy;
            if (Math.abs(dy) > 55 * d && Math.abs(dy) > Math.abs(dx)) {
                fired = true;
                send(P + "overview(" + (dy < 0) + ")");
            } else if (Math.abs(dx) > 70 * d) {
                fired = true;
                send(P + "cycle(" + (dx < 0 ? 1 : -1) + ")");
            }
        }
    }

    private void endAll(long now) {
        ui.removeCallbacks(hold);
        if (mode == ONE) {
            if (dragging) {
                dragging = false;
                send(P + "up()");
                lastTapT = 0;
            } else if (!moving && travel <= 8 * d && now - downT < TAP_MS) {
                send(P + "click()");
                if (dbl) {
                    lastTapT = 0;
                } else {
                    lastTapT = now;
                    lastTapX = lastX;
                    lastTapY = lastY;
                }
            }
        } else if (mode == TWO && !scrolled && travel < 12 * d && now - downT < TWO_TAP_MS) {
            send(P + "right()");
        }
        mode = NONE;
        flushNow();
    }

    private void cancelAll() {
        ui.removeCallbacks(hold);
        if (dragging) {
            dragging = false;
            send(P + "up()");
        }
        mode = NONE;
        flushNow();
    }

    private void startDrag() {
        dragging = true;
        sink.haptic();
        send(P + "down()");
    }

    private static float centroidX(MotionEvent ev) {
        float s = 0;
        for (int i = 0; i < ev.getPointerCount(); i++) s += ev.getX(i);
        return s / ev.getPointerCount();
    }

    private static float centroidY(MotionEvent ev) {
        float s = 0;
        for (int i = 0; i < ev.getPointerCount(); i++) s += ev.getY(i);
        return s / ev.getPointerCount();
    }

    /* ---------- trackpad / mouse eksternal (hover, klik, roda) ---------- */

    @Override
    public boolean onGenericMotionEvent(MotionEvent ev) {
        final int a = ev.getActionMasked();
        if (a == MotionEvent.ACTION_HOVER_MOVE || a == MotionEvent.ACTION_MOVE) {
            if (!Float.isNaN(hoverX)) queueMove(ev.getX() - hoverX, ev.getY() - hoverY);
            hoverX = ev.getX();
            hoverY = ev.getY();
        } else if (a == MotionEvent.ACTION_SCROLL) {
            float v = ev.getAxisValue(MotionEvent.AXIS_VSCROLL);
            float h = ev.getAxisValue(MotionEvent.AXIS_HSCROLL);
            if (v != 0 || h != 0) queueWheel(-h * 60f, -v * 60f);
            return true;
        } else if (a != MotionEvent.ACTION_BUTTON_PRESS && a != MotionEvent.ACTION_BUTTON_RELEASE) {
            return super.onGenericMotionEvent(ev);
        }
        int b = ev.getButtonState();
        int diff = b ^ buttons;
        buttons = b;
        if ((diff & MotionEvent.BUTTON_PRIMARY) != 0) {
            send(P + ((b & MotionEvent.BUTTON_PRIMARY) != 0 ? "down()" : "up()"));
        }
        if ((diff & MotionEvent.BUTTON_SECONDARY) != 0 && (b & MotionEvent.BUTTON_SECONDARY) != 0) {
            send(P + "right()");
        }
        return true;
    }

    /* ---------- pengirim ke JavaScript (digabung per frame) ---------- */

    private void queueMove(float dx, float dy) {
        accDx += dx;
        accDy += dy;
        schedule();
    }

    private void queueWheel(float dx, float dy) {
        accWx += dx;
        accWy += dy;
        schedule();
    }

    private void schedule() {
        if (!flushQueued) {
            flushQueued = true;
            postOnAnimation(flushRunnable);
        }
    }

    private void flushNow() {
        if (accDx != 0 || accDy != 0) {
            long now = System.currentTimeMillis();
            long dt = Math.max(4, now - lastFlush);
            lastFlush = now;
            send(String.format(Locale.US, P + "move(%.2f,%.2f,%d)", accDx, accDy, dt));
            accDx = accDy = 0;
        }
        if (accWx != 0 || accWy != 0) {
            send(String.format(Locale.US, P + "wheel(%.2f,%.2f)", accWx, accWy));
            accWx = accWy = 0;
        }
    }

    private void send(String js) {
        sink.js(js);
    }
}
