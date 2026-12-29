/* Verbindung vom Browser zur RTK-App auf demselben Handy. Wird so auch im Baufeldplaner verwendet.
   Ablauf: verbinden() öffnet die App über einen Verweis. Fehlt sie (oder ist sie älter als 0.9), lädt Chrome stattdessen die App-Datei.
   Die App verbindet sich, kehrt zurück und gibt auf 127.0.0.1 die Position heraus. SAPOS-Zugangsdaten kommen nie in den Browser. */
(function () {
  "use strict";
  var ORT = "http://127.0.0.1:47110/stand?k=", APK = "https://vitalijschefer.github.io/rtk/RTK.apk";
  var melden = function () { }, uhr = 0, start = 0, weg = false, letzte = 0, fragt = false, fehlte = false;
  var android = /Android/i.test(navigator.userAgent);
  function schluessel() {
    var k = sessionStorage.getItem("rtk-schluessel");
    if (!k) { k = Array.from(crypto.getRandomValues(new Uint8Array(20)), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); sessionStorage.setItem("rtk-schluessel", k); }
    return k;
  }
  function verweis() { return "intent://planer?k=" + schluessel() + "#Intent;scheme=baufeld-rtk;package=de.baufeld.festpunkt;S.browser_fallback_url=" + encodeURIComponent(APK) + ";end"; }
  /* art: verbinden | da | laden (App fehlt) | weg (Verbindung verloren) | geraet (kein Android) */
  function takt() {
    if (fragt) return;
    if (document.hidden) { weg = true; return; }
    if (!weg) { if (Date.now() - start > 3500) { fehlte = true; melden("laden"); } return; } // die Seite blieb vorn, also ging keine App auf
    fragt = true;
    var ab = new AbortController(), t = setTimeout(function () { ab.abort(); }, letzte ? 2500 : 30000); // beim ersten Mal fragt Chrome um Erlaubnis
    fetch(ORT + schluessel(), { cache: "no-store", signal: ab.signal }).then(function (a) { if (!a.ok) throw 0; return a.json(); }).then(function (s) { letzte = Date.now(); melden("da", s); }, function () {
      var j = Date.now();
      if (letzte) { if (j - letzte > 4000) melden("weg"); }
      else if (!fehlte && j - start > 25000) melden("weg");
    }).then(function () { clearTimeout(t); fragt = false; });
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden) weg = true; else if (uhr) { start = Math.max(start, Date.now() - 5000); takt(); } });
  window.RtkVerbindung = {
    beobachten: function (f) { melden = f; },
    verbinden: function () { // nur aus einem Tippen heraus
      if (!android) return melden("geraet");
      start = Date.now(); weg = false; letzte = 0; fehlte = false; melden("verbinden");
      clearInterval(uhr); uhr = setInterval(takt, 500);
      location.href = verweis();
    },
    beenden: function () { clearInterval(uhr); uhr = 0; },
    verweis: verweis, apk: APK
  };
})();
