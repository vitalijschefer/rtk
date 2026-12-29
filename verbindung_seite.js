/* Testseite: zeigt, was die RTK-App im Hintergrund liefert */
(function () {
  "use strict";
  var V = window.RtkVerbindung, R = window.Rechnen, $ = function (i) { return document.getElementById(i); }, seit = 0;
  function setze(i, t) { if ($(i).textContent !== t) $(i).textContent = t; }
  function lade(titel, text, knopf) { if ($("lade").hidden) { $("ladeBild").innerHTML = window.RtkLaden.bild(); $("lade").hidden = false; } setze("ladeTitel", titel); setze("ladeText", text); $("nochmal").hidden = !knopf; if (knopf) setze("nochmal", knopf); }
  function zu() { $("lade").hidden = true; $("ladeBild").textContent = ""; }
  function zahl(x) { return x.toFixed(3).replace(".", ","); }
  V.beobachten(function (art, s) {
    if (art === "verbinden") { seit = Date.now(); return lade("RTK wird verbunden", "Die RTK-App startet"); }
    if (art === "geraet") return lade("Nur am Android-Handy", "Die Station wird am Handy angesteckt. Öffne diese Seite dort in Chrome.");
    if (art === "laden") return lade("RTK-App wird geladen", "Die App fehlt oder ist älter. Download bestätigen, installieren, dann hier verbinden.", "Verbinden");
    if (art === "weg") return lade("Keine Verbindung zur RTK-App", "Sie wurde beendet oder Chrome darf nicht auf Geräte und Apps zugreifen.", "Neu verbinden");
    zu(); $("werte").hidden = false; $("los").hidden = true;
    var da = s.stand && s.stand !== "keine";
    setze("fix", s.stand === "fix" ? "FIX" : s.station === "fehlt" ? "Station anstecken" : s.station === "erlauben" ? "Zugriff auf die Station in der App erlauben" : s.netz === "kein Internet" ? "Kein Internet" : da ? "Noch kein FIX" : "Noch keine Position"); $("fix").className = s.stand === "fix" ? "gut" : "";
    if (da) { var u = R.utm(s.breite, s.laenge), g = typeof s.geoid === "number" ? s.geoid : window.Geoid.hoehe(s.breite, s.laenge), a = typeof s.antenne === "number" ? s.antenne : R.VORGABE.antenne; setze("wR", zahl(u.e)); setze("wH", zahl(u.n)); setze("wZ", g === null ? "–" : zahl(s.hoehe - a - g)); }
    else ["wR", "wH", "wZ"].forEach(function (i) { setze(i, "–"); });
    setze("neben", (da ? s.satelliten + " Satelliten · " : "") + (s.stationText || "") + " · App " + s.version);
  });
  $("los").onclick = $("nochmal").onclick = function () { V.verbinden(); };
  $("ladeZu").onclick = function () { zu(); if ($("werte").hidden) V.beenden(); };
})();
