/* Verbindung vom Browser zur RTK-App auf demselben Handy. Dieselbe Datei steckt im Baufeldplaner (bauen_j.py).
   Ablauf: verbinden() öffnet die App über einen Verweis. Fehlt sie oder ist sie älter als 0.10, lädt Chrome stattdessen die App-Datei.
   Die App verbindet sich, kehrt zurück und gibt auf 127.0.0.1 die Position heraus. SAPOS-Zugangsdaten kommen nie in den Browser. */
(function () {
  "use strict";
  var BASIS = "http://127.0.0.1:47110/", APK = "https://vitalijschefer.github.io/rtk/RTK.apk";
  var melden = function () { }, uhr = 0, start = 0, weg = false, letzte = 0, fragt = false, fehlte = false, probt = false, merk = {};
  var android = /Android/i.test(navigator.userAgent);
  /* Übersteht das Neuladen der Seite, falls Chrome sie unterwegs verwirft. Ohne Browserspeicher gilt es bis zum Schließen. */
  function lesen(n) { try { return sessionStorage.getItem(n) || merk[n]; } catch (x) { return merk[n]; } }
  function ablegen(n, w) { merk[n] = w; try { sessionStorage.setItem(n, w); } catch (x) { /* dann nur bis zum Schließen */ } }
  function schluessel() {
    var k = lesen("rtk-schluessel");
    if (!k) { k = Array.from(crypto.getRandomValues(new Uint8Array(20)), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); ablegen("rtk-schluessel", k); }
    return k;
  }
  function verweis(zugang) { return "intent://messen?k=" + schluessel() + (zugang ? "&z=1" : "") + "#Intent;scheme=baufeld-rtk;package=de.baufeld.festpunkt;S.browser_fallback_url=" + encodeURIComponent(APK) + ";end"; }
  function holen(was, frist) {
    var ab = new AbortController(), t = setTimeout(function () { ab.abort(); }, frist);
    return fetch(BASIS + was + (was.indexOf("?") < 0 ? "?" : "&") + "k=" + schluessel(), { cache: "no-store", signal: ab.signal }).then(function (a) { if (!a.ok) throw new Error(String(a.status)); return a.json(); })
      .then(function (s) { clearTimeout(t); return s; }, function (x) { clearTimeout(t); throw x; });
  }
  function da(s) { letzte = Date.now(); if (!merk.war) ablegen("rtk-war", merk.war = "1"); melden("da", s); }
  /* art: verbinden | da | laden (App fehlt) | weg (Verbindung verloren) | geraet (kein Android) */
  function takt() {
    if (fragt || probt) return;
    if (document.hidden) { weg = true; return; }
    if (!weg) { if (Date.now() - start > 3500) { fehlte = true; melden("laden"); } return; } // die Seite blieb vorn, also ging keine App auf
    fragt = true;
    holen("stand", letzte ? 2500 : 30000).then(da, function () { // beim ersten Mal fragt Chrome um Erlaubnis
      var j = Date.now();
      if (letzte) { if (j - letzte > 4000) melden("weg"); }
      else if (!fehlte && j - start > 25000) melden("weg");
    }).then(function () { fragt = false; });
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden) weg = true; else if (uhr) { start = Math.max(start, Date.now() - 5000); takt(); } });
  function oeffnen(zugang) { probt = false; start = Date.now(); weg = false; letzte = 0; fehlte = false; location.href = verweis(zugang); }
  window.RtkVerbindung = {
    beobachten: function (f) { melden = f; },
    /* Nur aus einem Tippen heraus. zugang: die App zeigt zuerst die SAPOS-Anmeldung */
    verbinden: function (zugang) {
      if (!android) return melden("geraet");
      start = Date.now(); melden("verbinden"); clearInterval(uhr); uhr = setInterval(takt, 500);
      if (zugang || !lesen("rtk-war")) return oeffnen(zugang);
      probt = true; // misst sie noch? Dann bleibt der Planer vorn
      holen("stand", 1500).then(function (s) { probt = false; weg = true; da(s); }, function () { if (uhr) oeffnen(false); });
    },
    verbunden: function () { return !!letzte && Date.now() - letzte < 4000; },
    /* neu?b=0|1&nach=Lauf rechnet von vorn, ende beendet die Messung im Hintergrund */
    befehl: function (was) { return holen(was, 3000); },
    beenden: function () { clearInterval(uhr); uhr = 0; probt = false; letzte = 0; },
    verweis: verweis, apk: APK
  };
})();
