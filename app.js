/* Bedienung. window.Handy kommt in der App aus MainActivity.java, auf der Webseite aus web/web.js (Beispieldaten). */
(function () {
  "use strict";
  var R = window.Rechnen, H = window.Handy, P = window.Plan, K = window.Karte, Z = window.Zeichen, A = window.Amtlich;
  var TREFFER = 0.03; // Abstand in m, ab dem der Punkt beim Aufsuchen als erreicht gilt
  function $(id) { return document.getElementById(id); }
  function setze(id, t) { if ($(id).textContent !== t) $(id).textContent = t; }
  function komma(x, n) { return x.toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n }); }
  function strecke(m) { m = Math.abs(m); return m >= 1000 ? komma(m / 1000, 1) + " km" : m < 1 ? komma(m * 100, 0) + " cm" : komma(m, m < 100 ? 2 : 0) + " m"; }

  var daten = { punkte: [], soll: [], reg: [], amt: { punkte: [] }, nr: "1", bez: "", ebenen: { plan: true }, kompass: true, fang: { end: true, mitte: false, schnitt: false, zentrum: true }, einst: { antenne: R.VORGABE.antenne, geoid: null, grenzeLage: R.VORGABE.grenzeLage, grenzeHoehe: R.VORGABE.grenzeHoehe, beidou: true } };
  try {
    var alt = JSON.parse(H.laden() || "null");
    if (alt) { daten.punkte = alt.punkte || []; daten.soll = alt.soll || []; daten.reg = alt.reg || []; daten.amt = alt.amt || { punkte: [] }; daten.nr = alt.nr || "1"; daten.bez = alt.bez || "";
      daten.reg.forEach(function (p) { if (!/^\d+$/.test(p.nr)) { p.bemerkung = p.bemerkung || p.nr; p.nr = R.nummer("", daten.reg.map(function (q) { return q.nr; })); } }); // bis 0.4 stand die Bezeichnung in P
       Object.assign(daten.einst, alt.einst); Object.assign(daten.ebenen, alt.ebenen); Object.assign(daten.fang, alt.fang); daten.kompass = alt.kompass !== false; }
  } catch (x) { setze("dateiHinweis", "Gespeicherte Punkte sind nicht lesbar."); }
  function sichern() { if (!H.ablegen(JSON.stringify(daten))) setze("dateiHinweis", "Speichern auf dem Handy ist fehlgeschlagen."); }

  var messung = null, ergebnis = null, letzter = {}, blatt = "", ziel = null;

  /* ---------- Blätter ---------- */
  var TITEL = { anmelden: "Anmelden", start: "RTK verbinden", koord: "Koordinaten", karte: "Abstecken", messung: "Punkt messen" };
  function zeige(b) {
    if (b !== blatt) melden("");
    blatt = b;
    Object.keys(TITEL).forEach(function (n) { $("b_" + n).hidden = n !== b; });
    setze("titel", b === "karte" && plan ? plan.name : TITEL[b]);
    document.body.classList.toggle("voll", b === "karte");
    $("zurueck").hidden = b === "anmelden" || b === "start";
    $("auf").hidden = b === "anmelden" || b === "messung";
    window.scrollTo(0, 0); zeigen(letzter);
    if (b === "karte") karteZeigen();
  }
  /* Auch für die Zurück-Taste von Android. Liefert false, wenn es nichts mehr zurückzugehen gibt. */
  function zurueck() {
    var d = document.querySelector("dialog[open]");
    if (d) { d.close(); return true; }
    if (blatt === "messung") { messungBeenden(); return true; }
    if (blatt === "karte" && reg) { reg = null; zeigen(letzter); return true; }
    if (blatt === "karte" && wahl.size) { wahl.clear(); regTafel.neu(); return true; }
    if (blatt === "koord" && fpTafel.wahl.size) { fpTafel.wahl.clear(); fpTafel.neu(); return true; }
    if (blatt === "karte" && tab !== "karte") { reiter("karte"); return true; }
    if (blatt === "karte" && ziel) { zielWeg(); return true; }
    if (blatt === "koord" || blatt === "karte") { zeige("start"); return true; }
    return false;
  }
  window.zurueck = zurueck;
  $("zurueck").onclick = zurueck;
  $("zuKoord").onclick = function () { zeige("koord"); };
  $("zuAbstecken").onclick = function () { zeige("karte"); };
  $("erlauben").onclick = function () { H.stationErlauben(); };
  $("neuAnmelden").onclick = function () { anmelden(); };

  /* ---------- Stand ---------- */
  function sapos(s) {
    if (!s.rechnet) return ["schlecht", "nicht angemeldet"];
    if (s.netz === "kein Internet") return ["schlecht", "kein Internet"];
    if (/ 401|unauthorized/i.test(s.saposText)) return ["schlecht", "Benutzername oder Passwort falsch"];
    if (/no mountp/i.test(s.saposText)) return ["schlecht", "Dienst nicht gefunden"];
    if (s.sapos >= 2) return s.korrekturen > 0 ? ["gut", "Korrekturen kommen an"] : ["warten", s.station === "gut" ? "verbunden, noch keine Korrekturen" : "verbunden, wartet auf die Station"];
    return ["warten", "verbindet"];
  }
  var STATION = { gut: ["gut", "verbunden"], warten: ["warten", "wartet auf Daten"], fehlt: ["warten", "nicht angesteckt"], erlauben: ["schlecht", "Zugriff fehlt"], fehler: ["schlecht", "gestört"] };
  function lage(s) {
    var p = sapos(s);
    if (p[0] === "schlecht") return ["schlecht", "SAPOS prüfen", p[1] + "."];
    if (s.station === "fehlt") return ["warten", "Station anstecken", "D-RTK 2 einschalten und mit dem OTG-Adapter am Handy anstecken."];
    if (s.station === "erlauben") return ["warten", "Zugriff erlauben", "Die Abfrage von Android bestätigen."];
    if (s.station === "fehler") return ["schlecht", "Station nicht lesbar", s.stationText + ". Neuer Versuch folgt."];
    if (s.stand === "fix") return ["gut", "FIX", "Zentimetergenau möglich. Sicherheit gibt erst die Kontrollmessung."];
    if (s.stand === "float") return ["warten", "Fast genau", "Noch Dezimeter bis Meter. Freie Sicht zum Himmel hilft."];
    if (s.stand === "einzel") return ["warten", "Noch metergenau", "Die Korrekturen von SAPOS fehlen noch."];
    return ["warten", "Noch keine Position", (s.stationText || "Warte auf Daten") + "."];
  }
  function ort(s) {
    if (!s.stand || s.stand === "keine") return null;
    var u = R.utm(s.breite, s.laenge), g = daten.einst.geoid;
    u.h = s.hoehe - daten.einst.antenne; u.z = g === null ? null : u.h - g;
    return u;
  }
  function punktfarbe(id, a) { $(id).className = a[0]; }
  function zeigen(s) {
    var l = lage(s), o = ort(s), p = sapos(s), t = STATION[s.station] || ["warten", "–"], n = s.stand === "fix" ? 3 : 1;
    $("chip").hidden = blatt === "anmelden" || blatt === "start";
    $("chip").dataset.art = l[0];
    setze("chip", { fix: "FIX", float: "kein FIX", einzel: "kein FIX" }[s.stand] || "keine Position");
    if (blatt === "start") {
      $("ampel").dataset.art = l[0]; setze("stand", l[1]); setze("hinweis", l[2]);
      punktfarbe("sSapos", p); setze("wSapos", p[1]); punktfarbe("sStation", t); setze("wStation", t[1]);
      punktfarbe("sFix", [s.stand === "fix" ? "gut" : "warten"]);
      setze("wSat", o ? (s.stand === "fix" ? "FIX, " : "rechnet, ") + s.satelliten + " Satelliten" : "wartet");
      $("erlauben").hidden = s.station !== "erlauben";
      $("neuAnmelden").hidden = !(p[0] === "schlecht" && s.netz !== "kein Internet");
      $("zuKoord").disabled = s.stand !== "fix"; $("ohneFix").hidden = s.stand === "fix";
    }
    if (blatt === "koord") {
      setze("wE", o ? komma(o.e, n) : "–"); setze("wN", o ? komma(o.n, n) : "–");
      setze("tH", daten.einst.geoid === null ? "Höhe (ellipsoidisch)" : "Höhe (NHN)");
      setze("wH", o ? komma(o.z === null ? o.h : o.z, n) : "–");
    }
    if (blatt === "karte") { blattZeigen(s, o); male(); }
  }

  /* ---------- Anmelden ---------- */
  function anmelden() {
    var z = JSON.parse(H.zugang() || "null");
    if (z) { $("zUser").value = z.benutzer; $("zHost").value = z.rechner; $("zPort").value = z.port; $("zDienst").value = z.dienst; }
    $("zPass").value = ""; setze("zugFehler", ""); zeige("anmelden");
  }
  $("zugForm").onsubmit = function (ev) {
    ev.preventDefault();
    var f = H.zugangSpeichern($("zHost").value.trim(), Number($("zPort").value) | 0, $("zDienst").value.trim(), $("zUser").value.trim(), $("zPass").value);
    setze("zugFehler", f);
    if (!f) { $("zPass").value = ""; document.activeElement.blur(); takt(); zeige("start"); }
  };
  $("zugWeg").onclick = function () { H.zugangLoeschen(); $("zUser").value = ""; $("einst").close(); anmelden(); };

  /* ---------- Messung: zweimal von vorn, danach wieder für Bewegung rechnen ---------- */
  function flaechen() { $("lauf").hidden = !messung; $("ergebnis").hidden = !ergebnis; }
  function beginnen() {
    ergebnis = null;
    messung = new R.Messung(daten.einst, function () { return H.neuRechnen(false); });
    flaechen(); fortschritt(); zeige("messung");
  }
  function messungBeenden() {
    if (messung) H.neuRechnen(true);
    messung = ergebnis = null; flaechen(); zeige("koord");
  }
  function fortschritt() {
    var zweite = messung.ergebnisse.length === 1;
    setze("laufTitel", zweite ? "2 von 2: Kontrolle" : "1 von 2: Messung");
    $("balken").value = Math.round(messung.anteil() * 100);
    var t = "Station senkrecht und ruhig halten. ";
    if (messung.dauert() > 300) t += "Seit 5 Minuten kein ruhiger FIX. Abstand zu Fassaden und Bäumen vergrößern und neu messen.";
    else if (messung.fixSeit === null) t += zweite ? "Die Berechnung beginnt noch einmal von vorn und wartet auf FIX." : "Die Berechnung beginnt von vorn und wartet auf FIX.";
    else t += "FIX erreicht, Werte werden gemittelt.";
    setze("laufText", t);
  }
  function abschluss() {
    ergebnis = messung.fertig; messung = null; H.neuRechnen(true);
    var e = ergebnis, v = "Abweichung zwischen Messung und Kontrolle: Lage " + komma(e.lage * 100, 1) + " cm, Höhe " + komma(e.hoehe * 100, 1) + " cm.";
    setze("ergTitel", e.geprueft ? "Geprüft" : "Kontrolle nicht bestanden");
    setze("ergText", e.geprueft ? v : v + " Mindestens eine der beiden Lösungen ist falsch. Bitte neu messen, wenn möglich mit mehr freiem Himmel.");
    $("ergForm").hidden = !e.geprueft;
    var a = daten.amt.punkte.filter(function (p) { return p.art === "lage" && Math.hypot(p.e - e.e, p.n - e.n) < 1; })[0]; // Vergleich, wenn auf einem amtlichen Punkt gemessen wurde
    if (a && e.geprueft) $("ergText").append(" Amtlicher Punkt " + a.nr + ": " + amtVergleich(a, e) + ".");
    $("nr").value = R.naechste(daten.punkte); $("bem").value = ""; setze("nrFehler", "");
    flaechen();
  }
  function belegt(nr) { return daten.punkte.some(function (p) { return p.nr === nr; }); }
  $("messen").onclick = beginnen;
  $("nochmal").onclick = beginnen;
  $("abbruch").onclick = $("verwerfen").onclick = messungBeenden;
  $("ergForm").onsubmit = function (ev) {
    ev.preventDefault();
    var nr = R.wort($("nr").value);
    if (!nr) return setze("nrFehler", "Punktnummer eintragen.");
    if (belegt(nr)) return setze("nrFehler", "Diese Punktnummer gibt es schon.");
    var e = ergebnis;
    daten.punkte.push({ nr: nr, bemerkung: $("bem").value.trim(), e: e.e, n: e.n, h: e.h, antenne: e.antenne, lage: e.lage, hoehe: e.hoehe, satelliten: e.satelliten, zeit: new Date().toISOString() });
    ergebnis = null; sichern(); flaechen(); punkte(); zeige("koord");
  };

  /* ---------- Punkttabelle PRHZB mit Bearbeiten im Feld und Mehrfachauswahl, für registrierte Punkte und Festpunkte ----------
     o: { liste: Schlüssel in daten, id: Vorsilbe der Elemente, zahl: P nur als Zahl, melden, neu: nach jeder Änderung, offen: Tabelle sichtbar, zusatz: kleine Zeile unter B } */
  var SPALTEN = [["nr", "Punktnummer"], ["e", "Rechtswert"], ["n", "Hochwert"], ["z", "Höhe NHN"], ["bemerkung", "Bezeichnung"]];
  function wert(p, k) { if (k === "z") { var h = hoehe(p); return h === null ? "–" : h.toFixed(3).replace(".", ","); } return typeof p[k] === "number" ? p[k].toFixed(3).replace(".", ",") : p[k] || ""; }
  function hoehe(p) { return daten.einst.geoid === null ? null : p.h - daten.einst.geoid; }
  function haken(an, name, f) { var b = document.createElement("button"); b.type = "button"; b.className = "haken"; b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", an); b.setAttribute("aria-label", name); if (an) Z.setze(b, "haken"); b.onclick = f; return b; }
  function vonHandGeaendert(p) { return !!p.hand && Object.keys(p.hand).length > 0; }
  function Tafel(o) {
    var t = this, bearb = null, zurueck = [], wahl = this.wahl = new Set(); // zurueck: rückgängig bis zum Schließen der App
    function el(x) { return $(o.id + x); }
    function liste() { return daten[o.liste]; }
    function nummern(ohne) { return liste().filter(function (q) { return q !== ohne; }).map(function (q) { return q.nr; }); }
    this.schliessen = function () { wahl.clear(); bearb = null; };
    this.zeigen = function () {
      var l = liste(), alle = l.length > 0 && wahl.size === l.length;
      el("Leer").hidden = l.length > 0; el("Tafel").hidden = !l.length; el("Rueck").disabled = !zurueck.length; el("Teilen").disabled = !l.length;
      el("Alle").replaceChildren(haken(alle, "Alle auswählen", function () { if (alle) wahl.clear(); else l.forEach(function (p) { wahl.add(p); }); t.neu(); }));
      el("Liste").replaceChildren.apply(el("Liste"), l.map(function (p) {
        var tr = document.createElement("tr"), td = document.createElement("td"), offen = bearb && bearb.p === p ? bearb.k : null; tr.className = wahl.has(p) ? "an" : "";
        td.append(haken(wahl.has(p), "Punkt " + p.nr + " auswählen", function () { if (!wahl.delete(p)) wahl.add(p); t.neu(); })); tr.append(td);
        function breit(s, n) { var w = document.createElement("td"); w.colSpan = n; w.append(feld(p, s)); tr.append(w); }
        SPALTEN.forEach(function (s, i) {
          if (offen === "nr") { if (i === 0) breit(s, 5); return; }
          if (offen && i > 0) { if (i === 1) breit(SPALTEN.find(function (x) { return x[0] === offen; }), 4); return; }
          var c = document.createElement("td"), b = document.createElement("button"), x = document.createElement("span"), z = s[0] === "bemerkung" && o.zusatz ? o.zusatz(p) : "";
          b.type = "button"; b.className = "zelle" + (p.hand && p.hand[s[0]] ? " hand" : ""); x.textContent = wert(p, s[0]); b.setAttribute("aria-label", s[1] + " " + x.textContent + " bearbeiten"); b.append(x);
          if (z) { var k = document.createElement("small"); k.textContent = z; b.append(k); }
          b.onclick = function () {
            if (s[0] === "z" && daten.einst.geoid === null) return o.melden("Für Höhen NHN zuerst die Geoidhöhe in den Einstellungen eintragen.");
            o.melden(""); bearb = { p: p, k: s[0] }; t.zeigen(); var f = $("feld"); f.focus(); f.select(); f.scrollIntoView({ block: "nearest" });
          };
          c.append(b); tr.append(c);
        });
        return tr;
      }));
    };
    this.neu = function () { bearb = null; o.melden(""); t.zeigen(); o.neu(); };
    function feld(p, s) {
      var f = document.createElement("input"), weg = false; f.id = "feld"; f.value = wert(p, s[0]); f.setAttribute("aria-label", s[1]); f.autocomplete = "off"; f.maxLength = 60; f.enterKeyHint = "done";
      if (s[0] === "e" || s[0] === "n" || s[0] === "z") f.inputMode = "decimal"; if (s[0] === "nr" && o.zahl) f.inputMode = "numeric";
      f.onkeydown = function (e) { if (e.key === "Enter") f.blur(); if (e.key === "Escape") { weg = true; f.blur(); } };
      f.onblur = function () { // erst speichern, dann neu zeichnen: Ein Tipp ins nächste Feld soll nicht verloren gehen
        if (!bearb || bearb.p !== p) return; bearb = null;
        if (!weg) o.melden(aendern(p, s[0], f.value));
        setTimeout(function () { if (!bearb && o.offen()) { t.zeigen(); o.neu(); } }, 250);
      };
      return f;
    }
    /* Liefert eine Fehlermeldung oder "". Der alte Wert bleibt bei Fehlern stehen. */
    function aendern(p, k, text) {
      if (text.trim() === wert(p, k)) return "";
      var alt = { nr: p.nr, bemerkung: p.bemerkung, e: p.e, n: p.n, h: p.h, hand: Object.assign({}, p.hand) }, x;
      if (k === "nr") {
        if (o.zahl) { x = text.trim(); if (!/^\d{1,9}$/.test(x)) return "P muss eine Zahl sein, nicht geändert."; x = String(Number(x)); }
        else { x = R.wort(text); if (!x) return "Punktnummer fehlt, nicht geändert."; }
        if (nummern(p).indexOf(x) >= 0) return "Punktnummer " + x + " gibt es schon, nicht geändert.";
        p.nr = x;
      } else if (k === "bemerkung") p.bemerkung = text.trim();
      else {
        x = R.zahl(text.replace(/\s/g, "")); if (x === null) return "Keine lesbare Zahl, nicht geändert.";
        if (k === "z") { if (x < -300 || x > 3000) return "Höhe NHN prüfen, nicht geändert."; p.h = x + daten.einst.geoid; }
        else { var neu = { nr: p.nr, e: p.e, n: p.n }; neu[k] = x; var g = R.pruefe(neu); if (g) return "Punkt " + g + ", nicht geändert."; p[k] = x; }
        p.hand = Object.assign({}, p.hand); p.hand[k] = true;
      }
      zurueck.push(function () { Object.assign(p, alt); }); sichern(); return "";
    }
    this.gewaehlt = function () { return liste().filter(function (p) { return wahl.has(p); }); };
    this.loeschen = function () {
      var weg = liste().map(function (p, i) { return [i, p]; }).filter(function (x) { return wahl.has(x[1]); });
      daten[o.liste] = liste().filter(function (p) { return !wahl.has(p); });
      zurueck.push(function () { weg.forEach(function (x) { while (nummern().indexOf(x[1].nr) >= 0) x[1].nr = x[1].nr.replace(/\d*$/, function (z) { return String(Number(z) + 1); }); liste().splice(x[0], 0, x[1]); }); });
      sichern(); wahl.clear(); t.neu();
    };
    el("Rueck").onclick = function () { var f = zurueck.pop(); if (f) { f(); sichern(); wahl.clear(); t.neu(); } };
  }

  /* ---------- Festpunkte ---------- */
  var fpTafel = new Tafel({ liste: "punkte", id: "fp", melden: function (x) { setze("dateiHinweis", x); }, offen: function () { return blatt === "koord"; }, neu: function () {
    var n = fpTafel.wahl.size; setze("fpTitel", n ? n + " gewählt" : "Festpunkte"); $("fpLoeschen").hidden = $("fpWeg").hidden = !n; $("fpRueck").hidden = n > 0;
  }, zusatz: function (p) { return vonHandGeaendert(p) ? "von Hand geändert" : R.pruefwort(p).replace("geprueft_", "geprüft ").replace("cm", " cm"); } });
  function punkte() { fpTafel.zeigen(); }
  $("fpLoeschen").onclick = function () { fpTafel.loeschen(); };
  $("fpWeg").onclick = function () { fpTafel.wahl.clear(); fpTafel.neu(); };
  $("fpTeilen").onclick = function () { teilen(fpTafel.wahl.size ? fpTafel.gewaehlt() : daten.punkte, "Festpunkte", false, function (x) { setze("dateiHinweis", x); }); };
  function teilen(l, art, wieGezeigt, melde) {
    if (daten.einst.geoid === null) return melde("Geoidhöhe in den Einstellungen eintragen. Sonst wäre Z in NRW um mehr als 40 m falsch.");
    melde(H.weitergeben(dateiname(art), R.prhzb(l, daten.einst.geoid, wieGezeigt)));
  }
  var dann = null;
  function fragen(text, ja, f) { dann = f; setze("frageText", text); setze("ja", ja); $("frage").showModal(); }
  $("ja").onclick = function () { $("frage").close(); dann(); };
  $("nein").onclick = function () { $("frage").close(); };
  function dateiname(art) {
    var d = new Date(), z = function (n) { return String(n).padStart(2, "0"); };
    return art + "_" + d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + "_" + z(d.getHours()) + z(d.getMinutes()) + ".txt";
  }

  /* ---------- Planung und Datei ---------- */
  var plan = null, bild = null, index = null, v = { x: 0, y: 0, s: 5, w: 0, cx: 0, cy: 0 }, gezeigt = false;
  function planSetzen(p) {
    plan = p; bild = p ? new K.Bild(p) : null; index = p ? new P.Index(p) : null; gezeigt = false; ziel = reg = fertig = davor = punkteSicht = anker = null; tab = "karte"; wahl.clear(); folgen = false;
  }
  function melden(t) { setze("karteHinweis", t); }
  function holen() { melden(""); $("anzeige").close(); H.dateiHolen(); }
  $("ladenKarte").onclick = $("planNeu").onclick = holen;
  window.dateiFehler = melden;
  /* Android stellt die gewählte Datei unter „datei“ bereit */
  window.dateiBereit = function () {
    melden("Datei wird gelesen …");
    fetch("datei").then(function (a) { if (!a.ok) throw 0; return a.text(); }).then(window.dateiDa, function () { melden("Datei lässt sich nicht lesen."); });
  };
  window.dateiDa = function (text) {
    melden("");
    if (/^\uFEFF?\s*\{/.test(text)) {
      try { planSetzen(P.ausDatei(text)); } catch (x) { melden(x.message); return; }
      zeige("karte");
      if (!H.planAblegen(JSON.stringify(plan, function (k, w) { return k === "pfad" || k === "box" ? undefined : w; }))) melden("Die Planung ist nur bis zum Schließen der App da, Speichern ging nicht.");
      return;
    }
    var l = R.lesen(text);
    if (!l.punkte.length) return melden("Keine Planung und keine Punkte gefunden. " + (l.fehler[0] || "Die Datei ist leer."));
    // Teilweise lesbare Dateien nicht stillschweigend übernehmen
    var neu = l.punkte.filter(function (p) { return !daten.soll.some(function (q) { return q.nr === p.nr; }); }), doppelt = l.punkte.length - neu.length;
    daten.soll = daten.soll.concat(neu.map(function (p) { return { nr: p.nr, e: p.e, n: p.n, bemerkung: p.bemerkung }; })); sichern(); gezeigt = false; zeige("karte");
    var m = [];
    if (l.fehler.length) m.push(l.fehler.length + (l.fehler.length === 1 ? " Zeile" : " Zeilen") + " nicht übernommen. " + l.fehler.slice(0, 3).join(". ") + ".");
    if (doppelt) m.push(doppelt + (doppelt === 1 ? " Punktnummer gab" : " Punktnummern gab") + " es schon, der alte Punkt bleibt.");
    melden(m.join(" "));
  };

  /* ---------- Abstecken: Karte, darunter genau ein Blatt und die Leiste ---------- */
  var tab = "karte"; // offenes Blatt: karte, reg (Registrieren aufgeklappt), punkte oder amtlich
  var anker = null; // bleibt fest, sonst springt die Karte beim ersten registrierten Punkt
  function nullpunkt() { if (plan) return plan.null; var p = daten.soll[0] || daten.reg[0] || daten.amt.punkte[0]; return anker || (anker = p ? [Math.round(p.e), Math.round(p.n)] : null) || [0, 0]; }
  function lokal(e, n) { var a = nullpunkt(); return [e - a[0], n - a[1]]; }
  function ichLokal() { var o = ort(letzter); return o ? lokal(o.e, o.n) : null; }
  function sichtbar(o) { return daten.ebenen[o.eb] !== false; }
  function reiter(t) {
    if (t !== tab) $("karteBlatt").classList.remove("hoch");
    if (tab === "punkte" && t !== tab) { regTafel.schliessen(); ansicht(punkteSicht); punkteSicht = null; }
    var neu = t !== tab; tab = t; melden("");
    if (t === "reg") { fertig = null; $("pNr").value = daten.nr; $("pBez").value = daten.bez; $("pBez").placeholder = ziel ? ziel.bez || ziel.name : "ohne"; }
    if (t === "punkte" && neu) { fertig = null; regTafel.zeigen(); }
    zeigen(letzter);
    if (t === "punkte" && neu && daten.reg.length) { punkteSicht = ansicht(); passe(daten.reg.map(function (p) { return lokal(p.e, p.n); }).concat(!plan ? [] : [[bild.box[0], bild.box[1]], [bild.box[2], bild.box[3]]])); }
  }
  $("tabKarte").onclick = function () { reiter("karte"); };
  $("tabReg").onclick = function () { reiter(tab === "reg" ? "karte" : "reg"); };
  $("tabPunkte").onclick = function () { reiter(tab === "punkte" ? "karte" : "punkte"); };
  /* Griff: nach oben auf, nach unten zu, Antippen wechselt */
  (function () {
    var g = $("griff"), y = null;
    g.addEventListener("pointerdown", function (e) { y = e.clientY; g.setPointerCapture(e.pointerId); });
    g.addEventListener("pointerup", function (e) {
      if (y === null || reg) return;
      var d = e.clientY - y, b = $("karteBlatt").classList, hoch = b.contains("hoch"); y = null;
      if (tab === "punkte" || tab === "amtlich") { if (d > 20 && !hoch) reiter("karte"); else { b.toggle("hoch", Math.abs(d) <= 20 ? !hoch : d < 0); male(); } }
      else reiter(Math.abs(d) <= 20 ? tab === "reg" ? "karte" : "reg" : d < 0 ? "reg" : "karte");
    });
  })();
  /* Ausschnitt merken (ohne Angabe) oder wiederherstellen; bezogen auf den oberen Kartenrand, weil das Blatt seine Höhe ändert */
  function ansicht(a) { if (!arguments.length) return v.cy ? { x: v.x, oben: v.y + v.cy / v.s, s: v.s } : null; if (a) { v.x = a.x; v.s = a.s; v.y = a.oben - v.cy / v.s; } }
  function passe(l, grenze) { // alle Stellen ins Bild
    var c = $("karte"), B = c.clientWidth, H = c.clientHeight - 14, x = l.map(function (p) { return p[0]; }), y = l.map(function (p) { return p[1]; }), xa = Math.min.apply(0, x), xb = Math.max.apply(0, x), ya = Math.min.apply(0, y), yb = Math.max.apply(0, y);
    v.cx = B / 2; v.cy = (H + 14) / 2; v.w = 0; v.s = Math.min(grenze || 60, (B - 56) / Math.max(xb - xa, 0.5), Math.max(20, H - 56) / Math.max(yb - ya, 0.5)); v.x = (xa + xb) / 2; v.y = (ya + yb) / 2 - 7 / v.s; male();
  }
  function karteZeigen() {
    var l = daten.soll.concat(daten.reg, sichtbar(AMT) ? daten.amt.punkte : []), da = !!plan || l.length > 0;
    da = da || tab === "amtlich"; $("ohnePlan").hidden = da; $("leiste").hidden = $("rund").hidden = !da;
    blattZeigen(letzter, ort(letzter));
    if (!gezeigt && (plan || l.length)) { passe(plan ? [[bild.box[0], bild.box[1]], [bild.box[2], bild.box[3]]] : l.map(function (p) { return lokal(p.e, p.n); })); gezeigt = true; }
    male();
  }
  var folgen = false, anfang = null, stufe = 0; // folgen: Die Karte läuft beim Gehen mit und zeigt dich und das Ziel
  var STUFEN = [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25, 50, 100, 250, 500, 1000];
  function male() {
    if (blatt !== "karte") return;
    var f = K.flaeche($("karte")), g = f.g, o = ichLokal(), b = blick(), z = ziel ? soll(ort(letzter)) : null, q = z ? lokal(z.e, z.n) : null, d = q && o ? Math.hypot(q[0] - o[0], q[1] - o[1]) : null;
    if (!f.B) return;
    if (v.cy) v.y += (v.cy - f.H / 2) / v.s; // das Blatt darunter ändert seine Höhe, die Karte bleibt oben stehen
    v.cx = f.B / 2; v.cy = f.H / 2;
    if (d !== null && !folgen && anfang !== null && letzter.stand === "fix" && (d < anfang - 1 || d < 1.5)) folgen = true; // losgegangen oder schon da
    var mit = folgen && d !== null && tab !== "punkte", r = Math.min(f.B, f.H - 14) / 2 - 16;
    if (mit) {
      if (!(d <= stufe && d > stufe * 0.35)) stufe = STUFEN.find(function (m) { return d <= m; }) || d;
      v.cy = (f.H - 14) / 2; v.x = o[0]; v.y = o[1]; v.s = r / stufe; v.w = (b || 0) * Math.PI / 180;
    }
    if (bild) bild.male(f, v, daten.ebenen, !v.w && !(mit && stufe < 5));
    if (!ziel && sichtbar(AMT)) daten.amt.punkte.slice().reverse().forEach(function (p) { K.amtlich(g, K.bild(v, lokal(p.e, p.n)), p.art); });
    if (!ziel) daten.soll.forEach(function (p) { K.soll(g, K.bild(v, lokal(p.e, p.n))); }); // unterwegs nur das eine Ziel zeigen
    if (ziel && ziel.linie) K.flucht(g, f, v, ziel.linie.map(function (p) { return lokal(p[0], p[1]); }));
    daten.reg.forEach(function (p) { K.markiert(g, K.bild(v, lokal(p.e, p.n)), wahl.has(p)); });
    if (mit) {
      g.lineWidth = 1; g.strokeStyle = "#9fb0bf"; g.fillStyle = "#465563"; g.font = "14px system-ui"; g.textAlign = "center"; g.textBaseline = "middle";
      [0.5, 1].forEach(function (k) { g.beginPath(); g.arc(v.cx, v.cy, r * k, 0, 7); g.stroke(); });
      g.fillText(stufe < 1 ? komma(stufe * 100, 0) + " cm" : komma(stufe, stufe % 1 ? 1 : 0) + " m", v.cx - r * 0.74 - 14, v.cy + r * 0.74 + 12);
      g.font = "600 15px system-ui"; g.fillText("N", v.cx - Math.sin(v.w) * (r + 8), v.cy - Math.cos(v.w) * (r + 8));
    }
    if (q) {
      var y = K.bild(v, q), gruen = d !== null && letzter.stand === "fix" && d <= TREFFER;
      if (o) { var a = K.bild(v, o); g.strokeStyle = gruen ? "#1f6b43" : "#123451"; g.lineWidth = 3; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(y[0], y[1]); g.stroke(); }
      if (mit || ziel.linie) K.soll(g, y, gruen); else K.fang(g, y, ziel.art);
    }
    if (o) K.ich(g, K.bild(v, o), b === null ? null : b * Math.PI / 180 - v.w, letzter.stand === "fix");
  }
  /* Linienende antippen: dieser Punkt ist das Ziel. Linie antippen: ihre Flucht ist das Ziel. Leere Stelle: Ziel aufheben. */
  function antippen(u) {
    if (reg || tab === "punkte") return;
    var tol = 24 / v.s, t = null, hatte = !!ziel || !!fertig, a = nullpunkt(); // 24 Bildpunkte: Finger statt Maus, im Planer sind es 12
    daten.soll.forEach(function (p) { var q = lokal(p.e, p.n), d = Math.hypot(q[0] - u[0], q[1] - u[1]); if (d <= tol && (!t || d < t.d)) t = { d: d, p: q, art: "end", name: p.nr + (p.bemerkung ? ", " + p.bemerkung : "") }; });
    if (!t && sichtbar(AMT)) daten.amt.punkte.forEach(function (p) { var q = lokal(p.e, p.n), d = Math.hypot(q[0] - u[0], q[1] - u[1]); if (d <= tol && (!t || d < t.d)) t = { d: d, amt: p }; });
    if (t && t.amt) return amtGehe(t.amt);
    t = t || (index ? index.fang(u, tol, { end: daten.fang.end, mitte: daten.fang.mitte, schnitt: daten.fang.schnitt, zentrum: daten.fang.zentrum, naechst: true }, null, sichtbar) : null);
    zielWeg(); melden(t || hatte ? "" : "Hier ist keine Linie. Näher heranzoomen und genau antippen.");
    if (!t) return;
    if (t.art === "naechst") gehe({ name: t.o.name + ", Flucht", linie: [t.seg.a, t.seg.b].map(function (p) { return [a[0] + p[0], a[1] + p[1]]; }) });
    else gehe({ name: t.name || t.o.name + (t.art !== "end" ? ", " + P.artText(t.art) : t.o.p.length > 1 ? (t.o.zu ? " Ecke " : " Punkt ") + (t.ecke + 1) : ""), e: a[0] + t.p[0], n: a[1] + t.p[1], art: t.art });
    var z = soll(ort(letzter)); einpassen([t.p, lokal(z.e, z.n)]);
  }
  var davor = null, punkteSicht = null; // Ausschnitt vor dem Losgehen und vor dem Öffnen der Punkte
  /* Standort und Ziel zusammen zeigen, falls eines davon nicht im Bild ist */
  function einpassen(l) {
    var c = $("karte"), B = c.clientWidth, H = c.clientHeight - 14, o = ichLokal(), q = l[0];
    if (folgen) return;
    if (o && Math.hypot(o[0] - q[0], o[1] - q[1]) < 2000) l.push(o); else l = [q];
    if (!l.every(function (p) { var k = K.bild(v, p); return k[0] > 24 && k[0] < B - 24 && k[1] > 24 && k[1] < H - 24; })) passe(l, v.s);
  }
  /* Ziel setzen: Entfernung und Richtung erscheinen sofort */
  function gehe(z) {
    davor = ansicht(); ziel = z; daten.bez = ""; $("pBez").value = ""; $("pBez").placeholder = z.bez || z.name; // neues Ziel: Bezeichnung nicht vom vorigen übernehmen
    fertig = null; folgen = false; stufe = 0;
    var o = ort(letzter); anfang = o ? R.weg(o, soll(o)).abstand : null;
    zeigen(letzter);
  }
  function zielWeg() { ziel = fertig = null; folgen = false; v.w = 0; ansicht(davor); davor = null; zeigen(letzter); }
  function vonHand() { folgen = false; davor = punkteSicht = null; anfang = null; v.w = 0; } // Karte selbst bewegt: läuft erst mit „Mein Standort“ wieder mit
  $("standort").onclick = function () { var o = ichLokal(); if (!o) return melden("Noch keine Position."); v.x = o[0]; v.y = o[1]; v.s = Math.max(v.s, 8); folgen = !!ziel; stufe = 0; male(); };
  $("ebenen").onclick = function () {
    function zeile(ziel, k, text, klasse, zeichen) {
      var l = document.createElement("label"), i = document.createElement("input"), f = document.createElement("span");
      l.className = "wahl"; i.type = "checkbox"; i.checked = ziel[k] !== false; i.onchange = function () { ziel[k] = i.checked; sichern(); male(); };
      f.className = klasse; f.textContent = zeichen || ""; f.setAttribute("aria-hidden", "true"); l.append(i, f, text); return l;
    }
    $("ebenenListe").replaceChildren.apply($("ebenenListe"), P.EBENEN.filter(function (e) { return plan && plan.objekte.some(function (o) { return o.eb === e[0]; }); }).map(function (e) { return zeile(daten.ebenen, e[0], e[1], "farbe " + e[0]); }).concat(daten.amt.punkte.length ? [zeile(daten.ebenen, AMT.eb, "Amtliche Festpunkte", "farbe amtlich")] : [], [zeile(daten, "kompass", "Nach Blickrichtung drehen", "fangzeichen", "➤")]));
    $("planWeg").hidden = !plan && !daten.soll.length;
    $("fangListe").replaceChildren.apply($("fangListe"), P.FANG.slice(0, 4).map(function (f) { return zeile(daten.fang, f[0], f[1], "fangzeichen", f[2]); }));
    $("planHinweise").replaceChildren.apply($("planHinweise"), (plan ? plan.hinweise : []).map(function (h) { var p = document.createElement("p"); p.textContent = h; return p; }));
    $("anzeige").showModal();
  };
  $("anzeigeZu").onclick = function () { $("anzeige").close(); };
  $("planWeg").onclick = function () { $("anzeige").close(); fragen("Planung vom Handy entfernen? Registrierte Punkte bleiben.", "Entfernen", function () { H.planAblegen(""); daten.soll = []; sichern(); planSetzen(null); zeige("karte"); }); };
  K.bedienen($("karte"), v, vonHand, male, antippen);
  window.addEventListener("resize", function () { zeigen(letzter); });

  /* ---------- Abstecken: zum Ziel ---------- */
  var kurs = null, kursZeit = 0;
  window.addEventListener("deviceorientationabsolute", function (e) {
    if (e.alpha === null) return;
    var k = (360 - e.alpha + (screen.orientation ? screen.orientation.angle : 0)) * Math.PI / 180;
    if (kurs === null) kurs = k; else kurs += Math.atan2(Math.sin(k - kurs), Math.cos(k - kurs)) * 0.2; // ruhiger Pfeil
    kursZeit = Date.now();
  });
  function blick() { return daten.kompass && kurs !== null && Date.now() - kursZeit < 3000 ? kurs * 180 / Math.PI : null; }
  /* Bei einer Linie der Fußpunkt vom eigenen Standort. Sie gilt über Anfang und Ende hinaus, damit sich längere Fluchten abstecken lassen. */
  function soll(o) { if (!ziel.linie) return ziel; var l = ziel.linie, f = o ? P.fuss([o.e, o.n], l[0], l[1], true).p : l[0]; return { e: f[0], n: f[1] }; }
  function hoeheText(h) { return daten.einst.geoid === null ? "Höhe NHN: Geoidhöhe fehlt" : h === null ? "" : "Höhe NHN " + komma(h, 3) + " m"; }
  /* Eine schmale Zeile: Pfeil, Entfernung, Richtung und gemessene Höhe. Beim Registrieren steht hier die Rückmeldung. */
  function blattZeigen(s, o) {
    var fix = s.stand === "fix", schlecht = R.kontrolle(s, daten.einst) === "schlecht", b = blick(), art = "", icon = "pfeil", dreh = 0, gross = "", name = "", text = "", h = "";
    if (fertig && ziel && o && Math.hypot(o.e - fertig.e, o.n - fertig.n) > 0.3) fertig = null; // auf der Flucht weitergegangen
    function teil(m, plus, minus) { return strecke(m) + " " + (m >= 0 ? plus : minus); }
    if (reg) { art = "gelb"; icon = "uhr"; gross = "Stehen bleiben"; text = reg.text; }
    else if (fertig) { art = "gruen"; icon = "haken"; gross = "Weitergehen"; name = "Punkt " + fertig.nr + " registriert"; text = fertig.neben ? neben(fertig) : ""; h = hoeheText(hoehe(fertig)); }
    else if (ziel) {
      var w = o ? R.weg(o, soll(o), b) : null; name = ziel.name;
      if (!w) { art = "gelb"; icon = "uhr"; gross = "–"; text = "Keine Position"; }
      else {
        var da = fix && !schlecht && w.abstand <= TREFFER && !ziel.grob;
        art = da ? "gruen" : fix && !schlecht ? "" : "gelb"; gross = strecke(w.abstand); if (da) icon = "haken"; else dreh = b === null ? Math.atan2(w.ost, w.nord) : Math.atan2(w.rechts, w.vor);
        text = !fix ? "Kein FIX, noch ungenau" : schlecht ? "Kontrolle weicht ab, bitte warten" : b !== null ? teil(w.vor, "vor", "zurück") + ", " + teil(w.rechts, "rechts", "links") : teil(w.nord, "N", "S") + ", " + teil(w.ost, "O", "W");
        if (ziel.grob && w.abstand <= 3) text = "Hier suchen, Lage nur auf Meter bekannt";
        h = hoeheText(fix ? o.z : null);
      }
    }
    $("ziel").hidden = !gross || tab === "punkte" || tab === "amtlich"; $("amtlich").hidden = tab !== "amtlich"; if (tab === "amtlich") amtWeiten(); $("ziel").className = "ziel " + art + (reg || fertig && fertig.neben && fertig.neben.text ? " misst" : "");
    if (gross) { Z.setze($("zielIcon"), icon); $("zielIcon").style.transform = "rotate(" + dreh + "rad)"; setze("abstand", gross); setze("zielName", name); setze("richtung", text); setze("hoehe", h); $("zielZu").hidden = !!fertig; $("zielZu").setAttribute("aria-label", reg ? "Abbrechen" : "Ziel aufheben"); }
    $("regForm").hidden = tab !== "reg" || !!reg; $("punkte").hidden = tab !== "punkte";
    if (tab === "reg") setze("regText", "Punkt " + nummer() + " registrieren");
    $("griff").hidden = !!reg || !$("ohnePlan").hidden; $("karteBlatt").hidden = $("ohnePlan").hidden && $("ziel").hidden && tab === "karte" && !$("karteHinweis").textContent;
    [["tabKarte", "karte"], ["tabReg", "reg"], ["tabPunkte", "punkte"]].forEach(function (x) { $(x[0]).setAttribute("aria-pressed", tab === x[1]); $(x[0]).disabled = !!reg; });
    $("zahl").hidden = !daten.reg.length; setze("zahl", String(daten.reg.length));
    $("tabs").hidden = wahl.size > 0; $("wahlLeiste").hidden = !wahl.size; setze("wahlZahl", wahl.size + " gewählt");
  }
  $("zielZu").onclick = function () { if (reg) { reg = null; zeigen(letzter); } else zielWeg(); };
  /* Nur zum Prüfen: Bildstelle zu Koordinaten */
  window.rtkBild = function (e, n) { return K.bild(v, lokal(e, n)); };
  /* Nur für die Webseite: Das Beispiel geht von selbst auf das gewählte Ziel zu */
  window.rtkZiel = function () { return blatt === "karte" && ziel && !reg && !fertig ? soll(ort(letzter)) : null; };

  /* ---------- Registrieren: messen, bis die Lage sicher ist, dann melden, dass es weitergehen kann ---------- */
  var reg = null, fertig = null;
  function nummer() { return R.nummer($("pNr").value || daten.nr, daten.reg.map(function (p) { return p.nr; })); }
  $("pNr").oninput = function () { this.value = this.value.replace(/\D/g, ""); setze("regText", "Punkt " + nummer() + " registrieren"); };
  $("pNr").onfocus = $("pBez").onfocus = function () { this.select(); };
  $("pBez").oninput = function () { daten.bez = this.value; };
  $("regForm").onsubmit = function (ev) {
    ev.preventDefault(); $("pNr").blur(); $("pBez").blur(); fertig = null; melden("");
    reg = { kurz: new R.Kurz(), seit: Date.now(), text: "", nr: nummer() }; registrieren(letzter); zeigen(letzter);
  };
  function registrieren(s) {
    var k = R.kontrolle(s, daten.einst);
    if (blatt !== "karte") { reg = null; return; }
    reg.kurz.nimm(s);
    if (reg.kurz.fertig || k === "schlecht") {
      if (reg.kurz.fertig && k === "gut") return registriert(reg.kurz.fertig, s);
      reg.kurz = new R.Kurz(); // die Lage bis zur bestandenen Kontrolle immer wieder frisch mitteln
    }
    reg.text = s.stand !== "fix" ? "Wartet auf FIX" : k === "schlecht" ? "Kontrolle weicht ab, rechnet neu" : k === "offen" ? "Kontrolle läuft noch" : "Messung läuft";
    if (Date.now() - reg.seit > 90000) reg.text += ". Mehr freier Himmel hilft.";
  }
  function registriert(m, s) {
    var o = { e: m.e, n: m.n }, p = { nr: reg.nr, bemerkung: daten.bez.trim() || (ziel ? ziel.bez || ziel.name : ""), e: m.e, n: m.n, h: m.h - daten.einst.antenne, lage: s.probeLage, hoehe: s.probeHoehe, zeit: new Date().toISOString(), neben: ziel ? { m: R.weg(o, soll(o)).abstand, linie: !!ziel.linie } : null };
    if (ziel && ziel.amt) p.neben.text = amtVergleich(ziel.amt, p);
    daten.reg.push(p); reg = null; daten.nr = R.nummer(p.nr, daten.reg.map(function (q) { return q.nr; })); sichern();
    tab = "karte"; // klappt nach jedem Punkt wieder zu
    if (!ziel || !ziel.linie) zielWeg(); // Punkt erledigt: zurück zur Übersicht. Eine Flucht bleibt für den nächsten Punkt gewählt.
    fertig = p;
    if (navigator.vibrate) navigator.vibrate([150, 100, 150]);
  }
  function neben(p) { return p.neben.text || strecke(p.neben.m) + " daneben"; }

  /* ---------- Registrierte Punkte ---------- */
  var regTafel = new Tafel({ liste: "reg", id: "reg", zahl: true, melden: melden, offen: function () { return tab === "punkte"; }, neu: function () { zeigen(letzter); }, zusatz: function (p) { return p.neben && p.neben.text && !vonHandGeaendert(p) ? p.neben.text : ""; } }), wahl = regTafel.wahl;
  $("punkteZu").onclick = function () { reiter("karte"); };
  $("wahlWeg").onclick = function () { wahl.clear(); regTafel.neu(); };
  $("wahlZeigen").onclick = function () { $("karteBlatt").classList.remove("hoch"); passe(regTafel.gewaehlt().map(function (p) { return lokal(p.e, p.n); }), 30); };
  $("wahlLoeschen").onclick = function () { regTafel.loeschen(); };
  $("regTeilen").onclick = function () { teilen(daten.reg, "Absteckpunkte", true, melden); };
  $("wahlTeilen").onclick = function () { teilen(regTafel.gewaehlt(), "Absteckpunkte", true, melden); };

  /* ---------- Amtliche Festpunkte in der Nähe (AFIS NRW) ---------- */
  var AMT = { eb: "amtlich" }, sucht = false, amtZeilen = [];
  function amtHolen(seite, felder) {
    H.afisFelder(felder || "");
    return fetch("afis/" + seite, { cache: "no-store" }).then(function (a) { if (!a.ok) throw new Error("AFIS NRW ist nicht erreichbar"); return a.text(); });
  }
  /* Gesucht wird um den eigenen Standort, ohne Position um die Kartenmitte */
  function amtOrt() { var o = ort(letzter), a = nullpunkt(); return o ? { e: o.e, n: o.n } : v.cy && (a[0] || a[1]) ? { e: a[0] + v.x, n: a[1] + v.y, mitte: true } : null; }
  function amtSuchen(r) {
    var o = amtOrt(); if (sucht) return;
    if (!o) { setze("amtText", "Noch keine Position. Station verbinden oder eine Planung öffnen, dann noch einmal suchen."); return; }
    sucht = true; setze("amtText", "Verbindet mit AFIS NRW …"); amtZeigen();
    (window.AmtlichBeispiel || A.suche)(o, r, amtHolen, function (t) { setze("amtText", t); }).then(function (l) {
      sucht = false; daten.amt = { punkte: l, e: o.e, n: o.n, r: r, mitte: !!o.mitte, zeit: new Date().toISOString() }; daten.ebenen[AMT.eb] = true; sichern(); amtZeigen();
      if (blatt !== "karte") return; karteZeigen(); if (l.length && !ziel) { var i = ichLokal(); passe(l.slice(0, 8).map(function (p) { return lokal(p.e, p.n); }).concat(i ? [i] : [])); gezeigt = true; }
    }).catch(function (x) { sucht = false; amtZeigen(); setze("amtText", (x.message || "Der Abruf ist fehlgeschlagen") + ". Internet prüfen und noch einmal suchen."); });
  }
  function amtOeffnen() {
    if (blatt !== "karte") { tab = "amtlich"; zeige("karte"); } else if (tab === "amtlich") return reiter("karte"); else reiter("amtlich");
    karteZeigen(); amtZeigen(); var o = amtOrt(), a = daten.amt;
    if (!a.zeit || o && !o.mitte && Math.hypot(o.e - a.e, o.n - a.n) > a.r / 2) amtSuchen(1000); // zuletzt woanders gesucht
  }
  $("amtRund").onclick = $("amtKoord").onclick = $("amtOhne").onclick = amtOeffnen;
  $("amtZu").onclick = function () { reiter("karte"); karteZeigen(); };
  $("amtNeu").onclick = function () { amtSuchen(1000); };
  $("amtWeit").onclick = function () { amtSuchen(3000); };
  function genauText(m) { return m < 0.01 ? komma(m * 1000, 0) + " mm" : m < 1 ? komma(m * 100, m < 0.1 && m * 100 % 1 > 0.01 ? 1 : 0) + " cm" : komma(m, 0) + " m"; }
  function amtZeigen() {
    var a = daten.amt, l = a.punkte, lage = l.filter(function (p) { return p.art === "lage"; }).length;
    $("amtNeu").disabled = sucht; $("amtWeit").hidden = sucht || !a.zeit || a.r >= 3000;
    if (!sucht) setze("amtText", !a.zeit ? "" : l.length ? lage + " mit genauer Lage, " + (l.length - lage) + " nur mit Höhe. Bis " + a.r / 1000 + " km um " + (a.mitte ? "die Kartenmitte" : "deinen Standort") + (window.AmtlichBeispiel ? ". Erfundene Beispielpunkte." : ", abgerufen am " + new Date(a.zeit).toLocaleDateString("de-DE") + " bei Geobasis NRW.") : "Im Umkreis von " + a.r / 1000 + " km ist kein Festpunkt verzeichnet.");
    amtZeilen = [];
    $("amtListe").replaceChildren.apply($("amtListe"), sucht ? [] : l.map(function (p) {
      var li = document.createElement("li"), b = document.createElement("button"), t = document.createElement("span"), n = document.createElement("b"), w = document.createElement("strong"), d = document.createElement("button");
      b.type = d.type = "button"; b.className = "fpZeile"; n.textContent = p.name || p.nr;
      t.append(n, p.marke + (p.art === "lage" ? ", Lage auf " + (p.genau ? genauText(p.genau) : "unbekannt genau") + (p.jahr ? " (" + p.jahr + ")" : "") : ", NHN " + komma(p.nhn, 3) + "\u00a0m (" + p.jahr + ")"));
      b.append(t, w); Z.setze(b, p.art === "lage" ? "fp" : "hfp", true); b.onclick = function () { reiter("karte"); amtGehe(p); };
      d.className = "fpBlatt"; d.setAttribute("aria-label", "Amtlicher Nachweis mit Skizze zu " + p.nr); Z.setze(d, "blatt"); d.onclick = function () { melden(H.nachweis(p.nr)); };
      amtZeilen.push([p, w]); li.append(b, d); return li;
    }));
    amtWeiten();
  }
  function amtWeiten() { var o = ort(letzter) || daten.amt; amtZeilen.forEach(function (z) { var t = strecke(Math.round(Math.hypot(z[0].e - o.e, z[0].n - o.n) + 0.5)); if (z[1].textContent !== t) z[1].textContent = t.replace(",00", ""); }); }
  function amtGehe(p) {
    if (tab === "amtlich") reiter("karte"); zielWeg(); melden("");
    gehe({ name: (p.name ? p.name + ", " : "") + p.marke, bez: "AFIS " + p.nr, e: p.e, n: p.n, art: "end", amt: p, grob: p.art === "hoehe" }); var i = ichLokal(), q = lokal(p.e, p.n); if (!folgen) { passe(i ? [q, i] : [q], 30); gezeigt = true; }
  }
  /* Gemessener Punkt gegen amtlichen Wert. Lagefestpunkt: ellipsoidische Höhe, damit die Geoidhöhe keine Rolle spielt. Höhenfestpunkt: Höhe des Bolzens über dem gemessenen Boden, mit dem Maßband prüfbar. */
  function amtVergleich(a, p) {
    function mass(m) { m = Math.abs(m); return m < 1 ? komma(m * 100, 1) + " cm" : komma(m, 3) + " m"; }
    if (a.art === "hoehe") { var h = hoehe(p); if (h === null) return "Für den Höhenvergleich fehlt die Geoidhöhe"; return "Festpunkt liegt " + mass(a.nhn - h) + (a.nhn >= h ? " höher" : " tiefer") + " als dein Punkt"; }
    var t = "Lage " + mass(Math.hypot(p.e - a.e, p.n - a.n)) + " daneben"; if (typeof a.hell !== "number") return t;
    return t + ", Höhe " + mass(p.h - a.hell) + (p.h >= a.hell ? " höher" : " tiefer");
  }

  /* ---------- Einstellungen ---------- */
  $("auf").onclick = function () {
    var e = daten.einst, z = JSON.parse(H.zugang() || "null");
    setze("zugStand", z ? "Bei SAPOS angemeldet als " + z.benutzer + "." : "Nicht bei SAPOS angemeldet."); $("zugWeg").hidden = !z;
    $("eAnt").value = komma(e.antenne, 3); $("eGeo").value = e.geoid === null ? "" : komma(e.geoid, 3);
    $("eLage").value = String(+(e.grenzeLage * 100).toFixed(2)).replace(".", ","); $("eHoehe").value = String(+(e.grenzeHoehe * 100).toFixed(2)).replace(".", ",");
    $("eBei").checked = e.beidou; setze("einstFehler", ""); $("einst").showModal();
  };
  $("zu").onclick = function () { $("einst").close(); };
  $("einstForm").onsubmit = function (ev) {
    ev.preventDefault();
    var a = R.zahl($("eAnt").value), leer = !$("eGeo").value.trim(), g = leer ? null : R.zahl($("eGeo").value), l = R.zahl($("eLage").value), h = R.zahl($("eHoehe").value);
    if (a === null || a < 0 || a > 5) return setze("einstFehler", "Antennenhöhe zwischen 0 und 5 m eintragen.");
    if (!leer && (g === null || g < 35 || g > 55)) return setze("einstFehler", "Geoidhöhe prüfen. In Deutschland liegt sie etwa zwischen 35 und 51 m.");
    if (l === null || l < 1 || l > 10 || h === null || h < 1 || h > 15) return setze("einstFehler", "Grenzwerte prüfen: Lage 1 bis 10 cm, Höhe 1 bis 15 cm.");
    var bei = $("eBei").checked, anders = bei !== daten.einst.beidou;
    daten.einst = { antenne: a, geoid: g, grenzeLage: l / 100, grenzeHoehe: h / 100, beidou: bei };
    sichern(); H.grenzen(l / 100, h / 100); if (anders) H.beidou(bei);
    setze("dateiHinweis", ""); punkte(); zeigen(letzter); $("einst").close();
  };

  /* ---------- Takt ---------- */
  function takt() {
    try { letzter = JSON.parse(H.stand()); } catch (x) { letzter = {}; }
    if (messung) {
      messung.nimm(letzter);
      if (messung.fertig) abschluss(); else fortschritt();
    }
    if (reg) registrieren(letzter);
    zeigen(letzter);
  }
  document.querySelectorAll("[data-ic]").forEach(function (e) { Z.setze(e, e.dataset.ic, true); });
  try { var alterPlan = H.planLaden(); if (alterPlan) planSetzen(P.ausDatei(alterPlan)); } catch (x) { melden("Die gespeicherte Planung ist nicht lesbar."); }
  H.grenzen(daten.einst.grenzeLage, daten.einst.grenzeHoehe);
  punkte(); flaechen(); takt();
  if (H.zugang()) zeige("start"); else anmelden();
  setInterval(takt, 500);
  setInterval(function () { if (blatt === "karte" && ziel && tab !== "punkte") { blattZeigen(letzter, ort(letzter)); male(); } }, 100); // Pfeil folgt dem Kompass
})();
