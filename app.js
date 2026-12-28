/* Bedienung. window.Handy kommt in der App aus MainActivity.java, auf der Webseite aus web/web.js (Beispieldaten). */
(function () {
  "use strict";
  var R = window.Rechnen, H = window.Handy, P = window.Plan, K = window.Karte, Z = window.Zeichen;
  var TREFFER = 0.03; // Abstand in m, ab dem der Punkt beim Aufsuchen als erreicht gilt
  function $(id) { return document.getElementById(id); }
  function setze(id, t) { if ($(id).textContent !== t) $(id).textContent = t; }
  function komma(x, n) { return x.toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n }); }
  function strecke(m) { m = Math.abs(m); return m >= 1000 ? komma(m / 1000, 1) + " km" : m < 1 ? komma(m * 100, 0) + " cm" : komma(m, m < 100 ? 2 : 0) + " m"; }

  var daten = { punkte: [], soll: [], reg: [], name: "1", ebenen: { plan: true }, kompass: true, fang: { end: true, mitte: false, schnitt: false }, einst: { antenne: R.VORGABE.antenne, geoid: null, grenzeLage: R.VORGABE.grenzeLage, grenzeHoehe: R.VORGABE.grenzeHoehe, beidou: true } };
  try {
    var alt = JSON.parse(H.laden() || "null");
    if (alt) { daten.punkte = alt.punkte || []; daten.soll = alt.soll || []; daten.reg = alt.reg || []; daten.name = alt.name || "1"; Object.assign(daten.einst, alt.einst); Object.assign(daten.ebenen, alt.ebenen); Object.assign(daten.fang, alt.fang); daten.kompass = alt.kompass !== false; }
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
    if (blatt === "karte" && wahl.size) { wahl.clear(); neuZeigen(); return true; }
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

  /* ---------- Gemessene Punkte ---------- */
  function eintrag(p, zeilen) {
    var t = document.createElement("div");
    [["b", p.nr + (p.bemerkung ? ", " + p.bemerkung : "")]].concat(zeilen.map(function (z) { return ["span", z]; })).forEach(function (z) { var x = document.createElement(z[0]); x.textContent = z[1]; t.append(x); });
    return t;
  }
  function punkte() {
    var g = daten.einst.geoid;
    $("leer").hidden = daten.punkte.length > 0; $("datei").hidden = daten.punkte.length === 0;
    $("liste").replaceChildren.apply($("liste"), daten.punkte.map(function (p) {
      var li = document.createElement("li"), k = document.createElement("button");
      k.type = "button"; k.textContent = "Löschen"; k.setAttribute("aria-label", p.nr + " löschen");
      k.onclick = function () { fragen("Punkt " + p.nr + " löschen? Er lässt sich nicht wiederherstellen.", "Löschen", function () { daten.punkte = daten.punkte.filter(function (q) { return q !== p; }); sichern(); punkte(); }); };
      li.append(eintrag(p, ["R " + komma(p.e, 3), "H " + komma(p.n, 3), g === null ? "ellipsoidisch " + komma(p.h, 3) + " m" : "Z " + komma(p.h - g, 3) + " m NHN", "Kontrolle: Lage " + komma(p.lage * 100, 1) + " cm, Höhe " + komma(p.hoehe * 100, 1) + " cm"]), k);
      return li;
    }));
  }
  var dann = null;
  function fragen(text, ja, f) { dann = f; setze("frageText", text); setze("ja", ja); $("frage").showModal(); }
  $("ja").onclick = function () { $("frage").close(); dann(); };
  $("nein").onclick = function () { $("frage").close(); };
  $("datei").onclick = function () {
    if (daten.einst.geoid === null) return setze("dateiHinweis", "Geoidhöhe in den Einstellungen eintragen. Sonst wäre Z in NRW um mehr als 40 m falsch.");
    setze("dateiHinweis", H.weitergeben(dateiname("Festpunkte"), R.prhzb(daten.punkte, daten.einst.geoid)));
  };
  function dateiname(art) {
    var d = new Date(), z = function (n) { return String(n).padStart(2, "0"); };
    return art + "_" + d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + "_" + z(d.getHours()) + z(d.getMinutes()) + ".txt";
  }

  /* ---------- Planung und Datei ---------- */
  var plan = null, bild = null, index = null, v = { x: 0, y: 0, s: 5, w: 0, cx: 0, cy: 0 }, gezeigt = false;
  function planSetzen(p) {
    plan = p; bild = p ? new K.Bild(p) : null; index = p ? new P.Index(p) : null; gezeigt = false; ziel = reg = fertig = davor = punkteSicht = null; tab = "karte"; wahl.clear(); folgen = false;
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
  var tab = "karte"; // offenes Blatt: karte, reg (Registrieren aufgeklappt) oder punkte
  function nullpunkt() { var p = daten.soll[0] || daten.reg[0]; return plan ? plan.null : p ? [Math.round(p.e), Math.round(p.n)] : [0, 0]; }
  function lokal(e, n) { var a = nullpunkt(); return [e - a[0], n - a[1]]; }
  function ichLokal() { var o = ort(letzter); return o ? lokal(o.e, o.n) : null; }
  function sichtbar(o) { return daten.ebenen[o.eb] !== false; }
  function reiter(t) {
    if (tab === "punkte" && t !== tab) { wahl.clear(); bearb = null; $("karteBlatt").classList.remove("hoch"); ansicht(punkteSicht); punkteSicht = null; }
    var neu = t !== tab; tab = t; melden("");
    if (t === "reg") { fertig = null; $("pName").value = daten.name; }
    if (t === "punkte" && neu) { fertig = null; tabelle(); }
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
      if (tab === "punkte") { if (d > 20 && !hoch) reiter("karte"); else { b.toggle("hoch", Math.abs(d) <= 20 ? !hoch : d < 0); male(); } }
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
    var l = daten.soll.concat(daten.reg), da = !!plan || l.length > 0;
    $("ohnePlan").hidden = da; $("leiste").hidden = $("rund").hidden = !da;
    blattZeigen(letzter, ort(letzter));
    if (!gezeigt && da) { passe(plan ? [[bild.box[0], bild.box[1]], [bild.box[2], bild.box[3]]] : l.map(function (p) { return lokal(p.e, p.n); })); gezeigt = true; }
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
    t = t || (index ? index.fang(u, tol, { end: daten.fang.end, mitte: daten.fang.mitte, schnitt: daten.fang.schnitt, naechst: true }, null, sichtbar) : null);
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
    davor = ansicht(); ziel = z; fertig = null; folgen = false; stufe = 0;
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
    $("ebenenListe").replaceChildren.apply($("ebenenListe"), P.EBENEN.filter(function (e) { return plan && plan.objekte.some(function (o) { return o.eb === e[0]; }); }).map(function (e) { return zeile(daten.ebenen, e[0], e[1], "farbe " + e[0]); }).concat([zeile(daten, "kompass", "Nach Blickrichtung drehen", "fangzeichen", "➤")]));
    $("planWeg").hidden = !plan && !daten.soll.length;
    $("fangListe").replaceChildren.apply($("fangListe"), P.FANG.slice(0, 3).map(function (f) { return zeile(daten.fang, f[0], f[1], "fangzeichen", f[2]); }));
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
    else if (fertig) { art = "gruen"; icon = "haken"; gross = "Weitergehen"; name = fertig.nr + " registriert"; text = fertig.neben ? neben(fertig) : ""; h = hoeheText(hoehe(fertig)); }
    else if (ziel) {
      var w = o ? R.weg(o, soll(o), b) : null; name = ziel.name;
      if (!w) { art = "gelb"; icon = "uhr"; gross = "–"; text = "Keine Position"; }
      else {
        var da = fix && !schlecht && w.abstand <= TREFFER;
        art = da ? "gruen" : fix && !schlecht ? "" : "gelb"; gross = strecke(w.abstand); if (da) icon = "haken"; else dreh = b === null ? Math.atan2(w.ost, w.nord) : Math.atan2(w.rechts, w.vor);
        text = !fix ? "Kein FIX, noch ungenau" : schlecht ? "Kontrolle weicht ab, bitte warten" : b !== null ? teil(w.vor, "vor", "zurück") + ", " + teil(w.rechts, "rechts", "links") : teil(w.nord, "N", "S") + ", " + teil(w.ost, "O", "W");
        h = hoeheText(fix ? o.z : null);
      }
    }
    $("ziel").hidden = !gross || tab === "punkte"; $("ziel").className = "ziel " + art + (reg ? " misst" : "");
    if (gross) { Z.setze($("zielIcon"), icon); $("zielIcon").style.transform = "rotate(" + dreh + "rad)"; setze("abstand", gross); setze("zielName", name); setze("richtung", text); setze("hoehe", h); $("zielZu").hidden = !!fertig; $("zielZu").setAttribute("aria-label", reg ? "Abbrechen" : "Ziel aufheben"); }
    $("regForm").hidden = tab !== "reg" || !!reg; $("punkte").hidden = tab !== "punkte";
    if (tab === "reg") setze("regText", nummer() + " registrieren");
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
  function nummer() { return R.nummer($("pName").value, daten.reg.map(function (p) { return p.nr; })); }
  $("pName").oninput = function () { setze("regText", nummer() + " registrieren"); };
  $("pName").onfocus = function () { this.select(); };
  $("regForm").onsubmit = function (ev) {
    ev.preventDefault(); $("pName").blur(); fertig = null; melden("");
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
    var o = { e: m.e, n: m.n }, p = { nr: reg.nr, bemerkung: ziel ? ziel.name : "", e: m.e, n: m.n, h: m.h - daten.einst.antenne, lage: s.probeLage, hoehe: s.probeHoehe, zeit: new Date().toISOString(), neben: ziel ? { m: R.weg(o, soll(o)).abstand, linie: !!ziel.linie } : null };
    daten.reg.push(p); reg = null; daten.name = R.nummer(p.nr, daten.reg.map(function (q) { return q.nr; })); sichern();
    tab = "karte"; // klappt nach jedem Punkt wieder zu
    if (!ziel || !ziel.linie) zielWeg(); // Punkt erledigt: zurück zur Übersicht. Eine Flucht bleibt für den nächsten Punkt gewählt.
    fertig = p;
    if (navigator.vibrate) navigator.vibrate([150, 100, 150]);
  }
  function neben(p) { return strecke(p.neben.m) + " daneben"; }
  function hoehe(p) { return daten.einst.geoid === null ? null : p.h - daten.einst.geoid; }

  /* ---------- Registrierte Punkte: Tabelle PRHZB, Bearbeiten im Feld, Mehrfachauswahl ---------- */
  var wahl = new Set(), bearb = null, zurueckholen = []; // zurueckholen: rückgängig bis zum Schließen der App
  var SPALTEN = [["nr", "Punktnummer"], ["e", "Rechtswert"], ["n", "Hochwert"], ["z", "Höhe NHN"], ["bemerkung", "Bemerkung"]];
  function wert(p, k) { if (k === "z") { var h = hoehe(p); return h === null ? "–" : h.toFixed(3).replace(".", ","); } return typeof p[k] === "number" ? p[k].toFixed(3).replace(".", ",") : p[k]; }
  function haken(an, name, f) { var b = document.createElement("button"); b.type = "button"; b.className = "haken"; b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", an); b.setAttribute("aria-label", name); if (an) Z.setze(b, "haken"); b.onclick = f; return b; }
  function tabelle() {
    var alle = daten.reg.length > 0 && wahl.size === daten.reg.length;
    $("regLeer").hidden = daten.reg.length > 0; $("tafel").hidden = !daten.reg.length;
    $("rueck").disabled = !zurueckholen.length; $("teilen").disabled = !daten.reg.length;
    $("hakenAlle").replaceChildren(haken(alle, "Alle auswählen", function () { if (alle) wahl.clear(); else daten.reg.forEach(function (p) { wahl.add(p); }); neuZeigen(); }));
    $("regListe").replaceChildren.apply($("regListe"), daten.reg.map(function (p) {
      var tr = document.createElement("tr"), td = document.createElement("td"); tr.className = wahl.has(p) ? "an" : "";
      td.append(haken(wahl.has(p), p.nr + " auswählen", function () { if (!wahl.delete(p)) wahl.add(p); neuZeigen(); })); tr.append(td);
      var offen = bearb && bearb.p === p ? bearb.k : null;
      SPALTEN.forEach(function (s, i) {
        if (offen && offen !== "nr" && i > 0) { if (i === 1) { var w = document.createElement("td"); w.colSpan = 4; w.append(feld(p, SPALTEN.find(function (x) { return x[0] === offen; }))); tr.append(w); } return; }
        if (offen === "nr") { if (i === 0) { var n = document.createElement("td"); n.colSpan = 5; n.append(feld(p, s)); tr.append(n); } return; }
        var t = document.createElement("td"), b = document.createElement("button"), x = document.createElement("span");
        b.type = "button"; b.className = "zelle" + (p.hand && p.hand[s[0]] ? " hand" : ""); x.textContent = wert(p, s[0]); b.setAttribute("aria-label", s[1] + " " + x.textContent + " bearbeiten"); b.append(x);
        b.onclick = function () { if (s[0] === "z" && daten.einst.geoid === null) return melden("Für Höhen NHN zuerst die Geoidhöhe in den Einstellungen eintragen."); melden(""); bearb = { p: p, k: s[0] }; tabelle(); var f = $("feld"); f.focus(); f.select(); f.scrollIntoView({ block: "nearest" }); };
        t.append(b); tr.append(t);
      });
      return tr;
    }));
  }
  function neuZeigen() { bearb = null; melden(""); tabelle(); zeigen(letzter); }
  function feld(p, s) {
    var f = document.createElement("input"), weg = false; f.id = "feld"; f.value = wert(p, s[0]); f.setAttribute("aria-label", s[1]); f.autocomplete = "off"; f.maxLength = 60; f.enterKeyHint = "done";
    if (s[0] === "e" || s[0] === "n" || s[0] === "z") f.inputMode = "decimal";
    f.onkeydown = function (e) { if (e.key === "Enter") f.blur(); if (e.key === "Escape") { weg = true; f.blur(); } };
    f.onblur = function () { // erst speichern, dann neu zeichnen: Ein Tipp ins nächste Feld soll nicht verloren gehen
      if (!bearb || bearb.p !== p) return; bearb = null;
      if (!weg) melden(aendern(p, s[0], f.value));
      setTimeout(function () { if (!bearb && tab === "punkte") { tabelle(); zeigen(letzter); } }, 250);
    };
    return f;
  }
  /* Liefert eine Fehlermeldung oder "". Der alte Wert bleibt bei Fehlern stehen. */
  function aendern(p, k, text) {
    if (text.trim() === wert(p, k)) return "";
    var alt = { nr: p.nr, bemerkung: p.bemerkung, e: p.e, n: p.n, h: p.h, hand: Object.assign({}, p.hand) }, x;
    if (k === "nr") {
      x = R.wort(text); if (!x) return "Punktnummer fehlt, nicht geändert."; if (daten.reg.some(function (q) { return q !== p && q.nr === x; })) return "Punktnummer " + x + " gibt es schon, nicht geändert.";
      p.nr = x;
    } else if (k === "bemerkung") p.bemerkung = text.trim();
    else {
      x = R.zahl(text.replace(/\s/g, "")); if (x === null) return "Keine lesbare Zahl, nicht geändert.";
      if (k === "z") { if (x < -300 || x > 3000) return "Höhe NHN prüfen, nicht geändert."; p.h = x + daten.einst.geoid; }
      else { var neu = { nr: p.nr, e: p.e, n: p.n }; neu[k] = x; var g = R.pruefe(neu); if (g) return "Punkt " + g + ", nicht geändert."; p[k] = x; }
      p.hand = Object.assign({}, p.hand); p.hand[k] = true;
    }
    zurueckholen.push(function () { Object.assign(p, alt); }); sichern(); return "";
  }
  $("rueck").onclick = function () { var f = zurueckholen.pop(); if (f) { f(); sichern(); wahl.clear(); neuZeigen(); } };
  $("punkteZu").onclick = function () { reiter("karte"); };
  $("wahlWeg").onclick = function () { wahl.clear(); neuZeigen(); };
  $("wahlZeigen").onclick = function () { $("karteBlatt").classList.remove("hoch"); passe(Array.from(wahl).map(function (p) { return lokal(p.e, p.n); }), 30); };
  $("wahlLoeschen").onclick = function () {
    var weg = daten.reg.map(function (p, i) { return [i, p]; }).filter(function (x) { return wahl.has(x[1]); });
    daten.reg = daten.reg.filter(function (p) { return !wahl.has(p); });
    zurueckholen.push(function () { weg.forEach(function (x) { var da = daten.reg.map(function (q) { return q.nr; }); if (da.indexOf(x[1].nr) >= 0) x[1].nr = R.nummer(x[1].nr, da); daten.reg.splice(x[0], 0, x[1]); }); });
    sichern(); wahl.clear(); neuZeigen();
  };
  function weitergeben(l) {
    if (daten.einst.geoid === null) return melden("Geoidhöhe in den Einstellungen eintragen. Sonst wäre Z in NRW um mehr als 40 m falsch.");
    melden(H.weitergeben(dateiname("Absteckpunkte"), R.prhzb(l, daten.einst.geoid, true)));
  }
  $("teilen").onclick = function () { weitergeben(daten.reg); };
  $("wahlTeilen").onclick = function () { weitergeben(daten.reg.filter(function (p) { return wahl.has(p); })); };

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
