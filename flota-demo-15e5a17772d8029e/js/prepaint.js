/* Pre-paint postavke teme i animacija (učitava se sinkrono prije CSS-a, bez inline skripte zbog CSP-a). */
(function () {
  try {
    var d = document.documentElement;
    var t = localStorage.getItem("dh-logix-flota.tema") === "tamna" ? "tamna" : "svijetla";
    d.dataset.theme = t;
    var aOff = localStorage.getItem("flota_animacije") === "0" || localStorage.getItem("dh-logix-flota.animacije") === "off";
    d.dataset.anim = aOff ? "0" : "1";
    d.dataset.animacije = aOff ? "off" : "on";
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = t === "tamna" ? "#080F20" : "#EEF4FB";
  } catch (e) {
    document.documentElement.dataset.theme = "svijetla";
    document.documentElement.dataset.anim = "1";
    document.documentElement.dataset.animacije = "on";
  }
})();
