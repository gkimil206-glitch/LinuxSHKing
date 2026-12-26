"use strict";
/* ===== Boot ===== */
ICON_THEME = S.iconTheme === "custom" ? "ubuntu" : S.iconTheme;
if (S.iconTheme !== "ubuntu" && S.iconTheme !== "custom") Themes.set(S.iconTheme);
Dens.apply(true);
applyTheme();
Wall.init();
Wall.apply();
Wall.restore();
I18N.observe();
const appLang = Native.appLang();
if (appLang === "id" || appLang === "en") { S.lang = appLang; } else if (appLang === "fr") { S.lang = "fr"; }
if (S.lang !== "id") I18N.apply(S.lang);
Panel.applySize(S.dock);
Panel.applyAuto(S.dockAuto);
Native.setPad(S.tp);
Shell.start();
/* muat ulang setelah ubah DPI/resolusi: langsung tampil tanpa splash, setup, atau layar kunci lagi */
const quietReload = location.hash.indexOf("#dens=") === 0;
Splash.run().then(() => Login.gate()).then(u => (u ? Cloud.start(u) : null)).then(() => Cloud.isSetup()).then(done => { if (done) S.setup = true; }).then(() => { if (!S.setup && !quietReload) return Setup.run(); }).then(() => { if (S.pass && !quietReload) Shell.lock(); });
if (location.hash === "#demo") {
  /* mode uji: buka beberapa jendela */
  WM.open("files");
}
