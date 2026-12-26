"use strict";
/* ===== Pemantau Sistem: proses (jendela) dan sumber daya nyata (FPS, heap JS) ===== */
Apps.reg({
  id: "monitor", name: "Pemantau Sistem", icon: IC.monitor, w: 600, h: 390,
  mount(w) {
    let tab = "proc", sel = null, fps = 0, frames = 0, tl = performance.now(), raf = 0, iv = 0;
    const HF = [], HM = [];
    const seg = h("div", {cls: "seg"}), view = h("div", {cls: "mon"});
    w.setCenter(seg);
    w.body.appendChild(view);
    const t0 = Date.now();
    const loop = n => { raf = requestAnimationFrame(loop); frames++; if (n - tl >= 1000) { fps = Math.round(frames * 1000 / (n - tl)); frames = 0; tl = n; HF.push(fps); if (HF.length > 60) HF.shift(); const m = performance.memory; if (m) { HM.push(m.usedJSHeapSize / 1048576); if (HM.length > 60) HM.shift(); } } };
    raf = requestAnimationFrame(loop);

    function chart(label, data, max, unit, color) {
      const c = h("canvas", {width: 520, height: 110, cls: "mon-c"}), g = c.getContext("2d");
      const st = getComputedStyle(document.documentElement);
      g.fillStyle = "rgba(128,128,128,.12)"; g.fillRect(0, 0, 520, 110);
      g.strokeStyle = "rgba(128,128,128,.25)"; g.lineWidth = 1;
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, i * 27.5); g.lineTo(520, i * 27.5); g.stroke(); }
      if (data.length > 1) {
        g.beginPath();
        data.forEach((v, i) => { const x = i * 520 / 59 + (60 - data.length) * 520 / 59, y = 108 - clamp(v / max, 0, 1) * 104; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
        g.strokeStyle = color; g.lineWidth = 2.5; g.stroke();
        g.lineTo(520, 110); g.lineTo((60 - data.length) * 520 / 59, 110); g.fillStyle = color + "33"; g.fill();
      }
      const last = data.length ? data[data.length - 1] : 0;
      return h("div", {cls: "mon-b"}, h("div", {cls: "mon-h"}, h("b", {text: label}), h("span", {text: last.toFixed(unit === "FPS" ? 0 : 1) + " " + unit})), c);
    }
    function draw() {
      seg.innerHTML = "";
      [["proc", "Proses"], ["res", "Sumber Daya"]].forEach(t => seg.appendChild(h("button", {text: t[1], cls: tab === t[0] ? "on" : "", on: {click: () => { tab = t[0]; draw(); }}})));
      view.innerHTML = "";
      if (tab === "proc") {
        const tb = h("table", {cls: "mon-t"}, h("thead", null, h("tr", null, ["Proses", "PID", "Elemen DOM", "Status"].map(x => h("th", {text: x})))));
        const body = h("tbody");
        WM.list.forEach(p => {
          const tr = h("tr", {cls: sel === p.pid ? "on" : "", on: {click: () => { sel = p.pid; draw(); }}},
            h("td", null, h("i", {html: p.app.icon, cls: "mon-i"}), p.app.name + (p.tt.textContent !== p.app.name ? " – " + p.tt.textContent : "")), h("td", {text: p.pid}), h("td", {text: p.el.querySelectorAll("*").length}), h("td", {text: p.min ? "Diperkecil" : p === WM.act ? "Aktif" : "Berjalan"}));
          body.appendChild(tr);
        });
        tb.appendChild(body);
        view.append(h("div", {cls: "mon-scroll"}, tb), h("div", {cls: "mon-f"}, h("span", {text: WM.list.length + " proses"}), h("button", {cls: "btn dng", text: "Akhiri Proses", on: {click: () => { const p = WM.list.find(x => x.pid === sel); if (p) { p.guard = null; WM.close(p); sel = null; draw(); } }}})));
      } else {
        const m = performance.memory;
        view.append(h("div", {cls: "mon-scroll"}, chart("Kecepatan bingkai", HF, 70, "FPS", "#26a269"),
          m ? chart("Memori heap JavaScript", HM, Math.max(64, Math.ceil(m.jsHeapSizeLimit / 1048576 / 8)), "MB", "#3584e4") : h("p", {cls: "st-hint", text: "Data memori heap tidak tersedia di WebView ini."}),
          h("div", {cls: "mon-kv"}, [["Elemen DOM", document.getElementsByTagName("*").length], ["Jendela terbuka", WM.list.length], ["Layar", innerWidth + "×" + innerHeight + " @" + devicePixelRatio.toFixed(2) + "x"], ["Berkas di memori", FS.fmtSize(FS.size(FS.root))],
            ["Aktif sejak", Math.floor((Date.now() - t0) / 60000) + " menit"]].map(k => h("div", null, h("span", {text: k[0]}), h("b", {text: String(k[1])}))))));
      }
    }
    iv = setInterval(() => { if (!w.min && (tab === "res" || tab === "proc")) { const sc = $(".mon-scroll", view), top = sc ? sc.scrollTop : 0; draw(); const s2 = $(".mon-scroll", view); if (s2) s2.scrollTop = top; } }, 1000);
    draw();
    return {destroy() { cancelAnimationFrame(raf); clearInterval(iv); }};
  }
});
