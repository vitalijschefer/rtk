/* Bedienung. window.Handy kommt in der App aus MainActivity.java, auf der Webseite aus web/web.js (Beispieldaten). */
(function () {
  "use strict";
  var R = window.Rechnen, H = window.Handy, P = window.Plan, K = window.Karte, Z = window.Zeichen, A = window.Amtlich, G = window.Geobasis, U = window.Geoid;
  var X = window.RtkRahmen; // nur im Baufeldplaner: Rahmen mit Reitern, siehe Vermessung/rahmen.js
  var TREFFER = 0.03; // Abstand in m, ab dem der Punkt beim Aufsuchen als erreicht gilt
  function $(id) { return document.getElementById(id); }
  function setze(id, t) { if ($(id).textContent !== t) $(id).textContent = t; }
  function komma(x, n) { return x.toLocaleString("de-DE", { minimumFractionDigits: n, maximumFractionDigits: n }); }
  function strecke(m) { m = Math.abs(m); return m >= 1000 ? komma(m / 1000, 1) + " km" : m < 1 ? komma(m * 100, 0) + " cm" : komma(m, m < 100 ? 2 : 0) + " m"; }

  var daten = { soll: [], reg: [], amt: { punkte: [] }, nr: "1", bez: "", ebenen: { plan: true, luft: true, flur: true }, auto: true, kompass: true, drehen: true, fang: { end: true, mitte: false, schnitt: false, zentrum: true }, einst: { antenne: R.VORGABE.antenne, geoid: null, grenzeLage: R.VORGABE.grenzeLage, grenzeHoehe: R.VORGABE.grenzeHoehe, beidou: true } };
  try {
    var alt = JSON.parse(H.laden() || "null");
    if (alt) { daten.soll = alt.soll || []; daten.reg = alt.reg || []; daten.amt = alt.amt || { punkte: [] }; daten.nr = alt.nr || "1"; daten.bez = alt.bez || "";
      daten.reg.forEach(function (p) { if (!/^\d+$/.test(p.nr)) { p.bemerkung = p.bemerkung || p.nr; p.nr = R.nummer("", daten.reg.map(function (q) { return q.nr; })); } }); // bis 0.4 stand die Bezeichnung in P
       Object.assign(daten.einst, alt.einst); if (!alt.auto) daten.einst.geoid = null; /* bis 0.7 von Hand, jetzt aus dem amtlichen Geoid */ Object.assign(daten.ebenen, alt.ebenen); Object.assign(daten.fang, alt.fang); daten.kompass = alt.kompass !== false; daten.drehen = alt.drehen !== false;
      (alt.punkte || []).forEach(function (p) { daten.reg.push(Object.assign({}, p, { nr: R.nummer("", daten.reg.map(function (q) { return q.nr; })), bemerkung: [p.nr, p.bemerkung].filter(Boolean).join(" "), fest: true })); }); } // bis 0.6 lagen Festpunkte in einer eigenen Liste
  } catch (x) { melden( "Gespeicherte Punkte sind nicht lesbar."); }
  function sichern() { if (!H.ablegen(JSON.stringify(daten))) melden( "Speichern auf dem Handy ist fehlgeschlagen."); }

  var letzter = {}, blatt = "", ziel = null;

  /* ---------- Blätter ---------- */
  function zeige(b) {
    blatt = b; melden("");
    $("b_anmelden").hidden = b !== "anmelden"; $("b_karte").hidden = b !== "karte";
    setze("titel", b === "anmelden" ? "Anmelden" : plan ? plan.name : "RTK");
    document.body.classList.toggle("voll", b === "karte");
    $("chip").hidden = $("auf").hidden = b === "anmelden";
    window.scrollTo(0, 0); zeigen(letzter);
    if (b === "karte") karteZeigen();
  }
  /* Nach dem Anmelden und beim Start: Karte. Fehlt noch der FIX, liegt die Verbindung darüber und schließt sich mit FIX von selbst. */
  var vonSelbst = false;
  /* ---------- Aufruf aus dem Baufeldplaner ----------
     Ladebild zeigen, bis SAPOS und Station verbunden sind, dann zurück in den Browser. Die App misst im Hintergrund weiter. */
  var ruf = 0; // seit wann, 0 = nicht gerufen
  function rufZeigen(an) { var war = !$("ruf").hidden; $("ruf").hidden = !an; if (an && !war) $("rufBild").innerHTML = window.RtkLaden.bild(); if (!an) $("rufBild").textContent = ""; }
  function rufBeginnen() { if (!H.zugang() || H.zugangGewuenscht()) { ruf = -1; anmelden(); return; } ruf = Date.now(); rufZeigen(true); rufTakt(); }
  function rufEnde() { ruf = 0; if (blatt !== "karte") beginnen(); setTimeout(function () { if (!ruf) rufZeigen(false); }, 600); }
  function rufTakt() {
    if (ruf <= 0) return;
    var s = letzter, p = sapos(s), t = Date.now() - ruf;
    if (/Passwort|Dienst nicht/.test(p[1])) { ruf = -1; rufZeigen(false); anmelden(); setze("zugFehler", "SAPOS: " + p[1] + "."); return; }
    setze("rufText", s.station === "erlauben" ? "Bitte die Abfrage von Android bestätigen." : p[0] === "schlecht" ? "SAPOS: " + p[1] + "." : p[0] !== "gut" ? "Anmeldung bei SAPOS" : s.station === "fehlt" ? "SAPOS ist bereit. Station noch anstecken." : s.station === "gut" ? "SAPOS und Station sind bereit" : "Station wird gelesen");
    if (t > 2200 && (p[0] === "gut" && s.station === "gut" || t > 6000 && s.station !== "erlauben" || t > 40000)) { if (H.zumPlaner()) rufEnde(); }
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden && ruf > 0) { H.hierBleiben(); rufEnde(); } }); // selbst weggewechselt
  window.fuerPlaner = rufBeginnen;
  $("rufBleiben").onclick = function () { H.hierBleiben(); rufEnde(); };
  function beginnen() { zeige("karte"); if (letzter.stand !== "fix") { reiter("status"); vonSelbst = true; } }
  /* Auch für die Zurück-Taste von Android. Liefert false, wenn es nichts mehr zurückzugehen gibt. */
  function zurueck() {
    var d = document.querySelector("dialog[open]");
    if (d) { d.close(); return true; }
    if (blatt !== "karte") return false;
    if (reg) { regAbbruch(); return true; }
    if (wahl.size) { wahl.clear(); regTafel.neu(); return true; }
    if (tab !== "karte") { reiter("karte"); return true; }
    if (ziel) { zielWeg(); return true; }
    return false;
  }
  window.zurueck = zurueck;
  $("erlauben").onclick = function () { H.stationErlauben(); };
  $("neuAnmelden").onclick = function () { anmelden(); };

  /* ---------- Stand ---------- */
  function sapos(s) {
    if (!s.rechnet) return ["schlecht", "nicht angemeldet"];
    if (s.netz === "kein Internet") return ["schlecht", "kein Internet"];
    if (/ 401|unauthorized/i.test(s.saposText)) return ["schlecht", "Benutzername oder Passwort falsch"];
    if (/no mountp/i.test(s.saposText)) return ["schlecht", "Dienst nicht gefunden"];
    if (s.sapos >= 2) return ["gut", "angenommen"];
    return ["warten", "verbindet"];
  }
  var STATION = { gut: ["gut", "verbunden"], warten: ["warten", "wartet auf Daten"], fehlt: ["warten", "nicht angesteckt"], erlauben: ["schlecht", "Zugriff fehlt"], fehler: ["schlecht", "gestört"] };
  function lage(s) {
    if (s.getrennt) return ["schlecht", "App nicht verbunden", "Die RTK-App läuft nicht mehr oder wurde noch nicht verbunden."];
    var p = sapos(s);
    if (p[0] === "schlecht") return ["schlecht", "SAPOS prüfen", p[1] + "."];
    if (s.station === "fehlt") return ["warten", "Station anstecken", "D-RTK 2 einschalten und mit dem OTG-Adapter am Handy anstecken."];
    if (s.station === "erlauben") return ["warten", "Zugriff erlauben", "Die Abfrage von Android bestätigen."];
    if (s.station === "fehler") return ["schlecht", "Station nicht lesbar", s.stationText + ". Neuer Versuch folgt."];
    if (s.stand === "fix") return ["gut", "FIX", "Zentimetergenau."];
    var k = korrekturen(s), n = s.satelliten, lange = floatSeit && Date.now() - floatSeit > 120000;
    if (k[0] !== "gut" && s.station === "gut") return ["warten", "Warum kein FIX?", p[0] === "gut" ? k[0] === "warten" ? "Alles verbunden. Die ersten Korrekturen von SAPOS kommen gleich." : "Die Korrekturen von SAPOS fehlen. Ohne sie bleibt die Lage nur metergenau." : "Die Verbindung zu SAPOS wird aufgebaut."];
    if (s.stand === "float") return ["warten", "Warum kein FIX?", n < 10 ? "Nur " + n + " Satelliten nutzbar. Weiter weg von Fassaden und Bäumen aufstellen." : lange ? "Seit " + Math.floor((Date.now() - floatSeit) / 60000) + " Minuten kein FIX. Weiter weg von Fassaden und Bäumen aufstellen. Hilft das nicht, den Messbericht teilen." : "Alles verbunden, die Berechnung läuft. Das dauert unter freiem Himmel meist rund eine Minute."];
    if (s.stand === "einzel") return ["warten", "Warum kein FIX?", "Korrekturen kommen an, passen aber noch nicht zu den Messungen der Station."];
    return ["warten", "Noch keine Position", (s.stationText || "Warte auf Daten") + "."];
  }
  var korrZahl = 0, korrZeit = 0, leerSeit = 0, floatSeit = 0; // leerSeit: verbunden, aber noch nie Korrekturen; wann zuletzt neue Korrekturen kamen, seit wann ohne FIX gerechnet wird
  function korrekturen(s) {
    if (!s.korrekturen) return leerSeit && Date.now() - leerSeit > 20000 ? ["schlecht", "kommen nicht an"] : ["warten", "warten"];
    var a = Math.round((Date.now() - korrZeit) / 1000);
    return a > 15 ? ["schlecht", "seit " + a + " s keine neuen"] : ["gut", "kommen an" + (s.basis ? ", " + s.basis + " Satelliten" : "")];
  }
  function merken(s) {
    if (s.korrekturen !== korrZahl) { korrZahl = s.korrekturen; korrZeit = Date.now(); }
    if (s.korrekturen || !(s.sapos >= 2) || s.station !== "gut") leerSeit = 0; else if (!leerSeit) leerSeit = Date.now();
    if (s.stand !== "float" && s.stand !== "einzel") floatSeit = 0; else if (!floatSeit) floatSeit = Date.now();
    var jetzt = Date.now(); if (jetzt - (bericht.length ? bericht[bericht.length - 1][0] : 0) < 5000) return;
    bericht.push([jetzt, s.stand, s.satelliten, s.ratio, s.alter, s.korrekturen, s.messungen, s.fehlerhaft, s.bahnen, s.gps, s.glonass, s.galileo, s.beidou, s.basis, s.basisWeg, s.snr, s.proben, s.sapos, s.station, s.netz, s.saposText, s.stationText]); if (bericht.length > 1440) bericht.shift(); // zwei Stunden
  }
  /* Messbericht: Verlauf alle 5 s, damit sich die Ursache auch hinterher finden lässt */
  var bericht = [];
  function berichtText() {
    var s = letzter, z = JSON.parse(H.zugang() || "null"), kopf = ["Zeit", "Stand", "Sat", "Ratio", "Alter", "Korrekturen", "Messungen", "Fehlerhaft", "Bahnen", "GPS", "GLO", "GAL", "BDS", "SatSapos", "BasisKm", "SNR", "Proben", "Sapos", "Station", "Netz", "SaposText", "StationText"];
    var l = ["RTK " + H.version() + " Messbericht " + new Date().toISOString(), "Ort ungefaehr " + (s.breite ? s.breite.toFixed(1) + " " + s.laenge.toFixed(1) : "unbekannt") + ", Dienst " + (z ? z.dienst : "keiner") + ", BeiDou " + (daten.einst.beidou ? "an" : "aus") + ", Antenne " + daten.einst.antenne, kopf.join(";")];
    bericht.forEach(function (b) { l.push(b.map(function (x, i) { x = i ? String(x === undefined ? "" : x) : new Date(x).toISOString().slice(11, 19); if (z && z.benutzer) x = x.split(z.benutzer).join("***"); return x.replace(/[;\r\n]/g, " "); }).join(";")); });
    return l.join("\r\n").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss").replace(/[^\x20-\x7e\r\n]/g, "?") + "\r\n";
  }
  $("bericht").onclick = function () { melden(H.weitergeben(dateiname("Messbericht"), berichtText())); };
  $("chip").onclick = function () { if (reg) return; vonSelbst = false; reiter(tab === "status" ? "karte" : "status"); };
  $("statusZu").onclick = function () { reiter("karte"); };
  /* Geoidhöhe an einer Stelle: von Hand eingetragen, sonst aus dem GCG2016. Außerhalb von NRW null. */
  function geoidhoehe(p) { if (daten.einst.geoid !== null) return daten.einst.geoid; var g = R.geo(p.e, p.n); return U.hoehe(g.breite, g.laenge); }
  function zahlText(x, n) { return x.toFixed(n).replace(".", ","); } // Koordinaten wie in der Punktdatei, ohne Tausenderpunkte
  function ort(s) {
    if (!s.stand || s.stand === "keine") return null;
    var u = R.utm(s.breite, s.laenge), g;
    u.h = s.hoehe - daten.einst.antenne; g = geoidhoehe(u); u.z = g === null ? null : u.h - g;
    return u;
  }
  function zeigen(s) {
    var o = ort(s), n = s.stand === "fix" ? 3 : 1;
    if (blatt !== "karte") return;
    $("chip").dataset.art = lage(s)[0]; setze("chipText", { fix: X && s.probeLage > 0 && R.kontrolle(s, daten.einst) === "gut" ? "FIX · " + Math.max(1, Math.ceil(s.probeLage * 100)) + " cm" : "FIX", float: "kein FIX", einzel: "kein FIX" }[s.stand] || "keine Position");
    if (tab === "status") statusZeigen(s);
    $("lage").className = !o ? "ohne" : s.stand === "fix" ? "" : "ungenau"; // eigener Standort, immer sichtbar
    setze("wE", o ? zahlText(o.e, n) : "–"); setze("wN", o ? zahlText(o.n, n) : "–"); setze("tH", o && o.z === null ? "Höhe ellipsoid." : "Höhe NHN"); setze("wH", o ? zahlText(o.z === null ? o.h : o.z, n) : "–");
    if (!gezeigt) karteZeigen(); else { blattZeigen(s, o); male(); }
  }
  function statusZeigen(s) {
    var l = lage(s), p = sapos(s), t = STATION[s.station] || ["warten", "–"], k = korrekturen(s), da = (s.gps || 0) + (s.glonass || 0) + (s.galileo || 0) + (s.beidou || 0);
    function zeile(id, art, w, text) { $(id).className = art; setze(w, text); }
    setze("stand", l[1]); setze("hinweis", l[2]); $("pruefliste").hidden = !!s.getrennt;
    zeile("sStation", t[0], "wStation", t[1]);
    zeile("sNetz", s.netz === "kein Internet" ? "schlecht" : "gut", "wNetz", s.netz || "–");
    zeile("sSapos", s.netz === "kein Internet" ? "warten" : p[0], "wSapos", s.netz === "kein Internet" ? "wartet" : p[1]);
    zeile("sKorr", k[0], "wKorr", k[1]);
    zeile("sSat", s.stand && s.stand !== "keine" ? s.satelliten >= 10 ? "gut" : "schlecht" : "warten", "wSat", s.stand && s.stand !== "keine" ? s.satelliten + " genutzt" + (da ? ", " + da + " empfangen" : "") : "warten");
    $("erlauben").hidden = !s.getrennt && s.station !== "erlauben"; setze("erlauben", s.getrennt ? "Neu verbinden" : "Zugriff auf die Station erlauben"); $("neuAnmelden").hidden = !!s.getrennt || !(p[0] === "schlecht" && s.netz !== "kein Internet");
  }

  /* ---------- Anmelden ---------- */
  function anmelden() {
    if (X) return X.zugang(); // das Passwort gehört nur in die App
    var z = JSON.parse(H.zugang() || "null");
    if (z) { $("zUser").value = z.benutzer; $("zHost").value = z.rechner; $("zPort").value = z.port; $("zDienst").value = z.dienst; }
    $("zPass").value = ""; setze("zugFehler", ""); zeige("anmelden");
  }
  $("zugForm").onsubmit = function (ev) {
    ev.preventDefault();
    var f = H.zugangSpeichern($("zHost").value.trim(), Number($("zPort").value) | 0, $("zDienst").value.trim(), $("zUser").value.trim(), $("zPass").value);
    setze("zugFehler", f);
    if (!f) { $("zPass").value = ""; document.activeElement.blur(); takt(); if (ruf < 0) rufBeginnen(); else beginnen(); }
  };
  $("zugWeg").onclick = function () { H.zugangLoeschen(); $("zUser").value = ""; $("einst").close(); anmelden(); };

  /* ---------- Punkttabelle PRHZB mit Bearbeiten im Feld und Mehrfachauswahl ----------
     o: { liste: Schlüssel in daten, id: Vorsilbe der Elemente, zahl: P nur als Zahl, melden, neu: nach jeder Änderung, offen: Tabelle sichtbar, zusatz: kleine Zeile unter B } */
  var SPALTEN = [["nr", "Punktnummer"], ["e", "Rechtswert"], ["n", "Hochwert"], ["z", "Höhe NHN"], ["bemerkung", "Bezeichnung"]];
  function wert(p, k) { if (k === "z") { var h = hoehe(p); return h === null ? "–" : h.toFixed(3).replace(".", ","); } return typeof p[k] === "number" ? p[k].toFixed(3).replace(".", ",") : p[k] || ""; }
  function hoehe(p) { var g = geoidhoehe(p); return g === null || typeof p.h !== "number" ? null : p.h - g; }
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
          if (z) { var k = document.createElement("small"); k.textContent = z; if (p.fest) Z.setze(k, "fp", true); b.append(k); }
          b.onclick = function () {
            if (s[0] === "z" && geoidhoehe(p) === null) return o.melden("Außerhalb von NRW für Höhen NHN zuerst die Geoidhöhe in den Einstellungen eintragen.");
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
        if (k === "z") { if (x < -300 || x > 3000) return "Höhe NHN prüfen, nicht geändert."; p.h = x + geoidhoehe(p); }
        else { var neu = { nr: p.nr, e: p.e, n: p.n }; neu[k] = x; var g = R.pruefe(neu); if (g) return "Punkt " + g + ", nicht geändert."; var z = p.hand && p.hand.z ? hoehe(p) : null; p[k] = x; if (z !== null && geoidhoehe(p) !== null) p.h = z + geoidhoehe(p); } // eine eingetippte Höhe bleibt, wie sie ist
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

  function teilen(l, melde) {
    if (X) return X.teilen(l);
    var fest = l.filter(function (p) { return p.fest; }).length, art = !fest ? "Absteckpunkte" : fest === l.length ? "Festpunkte" : "Punkte";
    if (l.some(function (p) { return hoehe(p) === null; })) return melde("Mindestens ein Punkt liegt außerhalb von NRW. Dafür die Geoidhöhe in den Einstellungen eintragen, sonst wäre Z um mehr als 40 m falsch.");
    melde(H.weitergeben(dateiname(art), R.prhzb(l, geoidhoehe)));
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
    plan = p; bild = p ? new K.Bild(p) : null; index = p ? new P.Index(p) : null; gezeigt = false; ziel = reg = fertig = davor = punkteSicht = anker = null; tab = "karte"; wahl.clear(); folgen = selbst = false; richt = null;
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
  var tab = "karte"; // offenes Blatt: karte (zugeklappt), reg (Messen), punkte, amtlich oder status
  var anker = null; // bleibt fest, sonst springt die Karte beim ersten registrierten Punkt
  function nullpunkt() { if (plan) return plan.null; var p = daten.soll[0] || daten.reg[0] || daten.amt.punkte[0] || ort(letzter); return anker || (anker = p ? [Math.round(p.e), Math.round(p.n)] : null) || [0, 0]; }
  function lokal(e, n) { var a = nullpunkt(); return [e - a[0], n - a[1]]; }
  function ichLokal() { var o = ort(letzter); return o ? lokal(o.e, o.n) : null; }
  function sichtbar(o) { return daten.ebenen[o.eb] !== false; }
  function reiter(t) {
    if (t !== tab) $("karteBlatt").classList.remove("hoch");
    if (tab === "punkte" && t !== tab) { regTafel.schliessen(); ansicht(punkteSicht); punkteSicht = null; }
    if (tab === "status" && t !== tab && vonSelbst) { vonSelbst = false; if (!ziel && !selbst) gezeigt = false; } // Übersicht neu einpassen, jetzt ist mehr Platz
    var neu = t !== tab; tab = t; melden("");
    if (t === "reg") { fertig = null; $("pNr").value = R.nummer(daten.nr, daten.reg.map(function (p) { return p.nr; })); $("pBez").value = daten.bez; $("pBez").placeholder = ziel ? ziel.bez || ziel.name : "ohne"; }
    if (t === "punkte" && neu) { fertig = null; regTafel.zeigen(); }
    zeigen(letzter);
    if (t === "punkte" && neu && daten.reg.length) { punkteSicht = ansicht(); passe(daten.reg.map(function (p) { return lokal(p.e, p.n); }).concat(!plan ? [] : [[bild.box[0], bild.box[1]], [bild.box[2], bild.box[3]]])); }
  }
  $("regZu").onclick = function () { reiter("karte"); };
  $("tabReg").onclick = function () { reiter("reg"); };
  $("tabPunkte").onclick = function () { reiter(tab === "punkte" ? "karte" : "punkte"); };
  /* Griff: nach oben auf, nach unten zu, Antippen wechselt */
  (function () {
    var g = $("griff"), y = null;
    g.addEventListener("pointerdown", function (e) { y = e.clientY; g.setPointerCapture(e.pointerId); });
    g.addEventListener("pointerup", function (e) {
      if (y === null || reg) return;
      var d = e.clientY - y, b = $("karteBlatt").classList, hoch = b.contains("hoch"); y = null;
      if (tab === "punkte" || tab === "amtlich") { if (d > 20 && !hoch) reiter("karte"); else { b.toggle("hoch", Math.abs(d) <= 20 ? !hoch : d < 0); male(); } }
      else if (tab !== "karte") { if (d > -20) reiter("karte"); } else if (d < 20) reiter("reg");
    });
  })();
  /* Ausschnitt merken (ohne Angabe) oder wiederherstellen; bezogen auf den oberen Kartenrand, weil das Blatt seine Höhe ändert */
  function ansicht(a) { if (!arguments.length) return v.cy ? { x: v.x, oben: v.y + v.cy / v.s, s: v.s } : null; if (a) { v.x = a.x; v.s = a.s; v.y = a.oben - v.cy / v.s; } }
  function passe(l, grenze) { // alle Stellen ins Bild
    var c = $("karte"), B = c.clientWidth, H = c.clientHeight - 14, x = l.map(function (p) { return p[0]; }), y = l.map(function (p) { return p[1]; }), xa = Math.min.apply(0, x), xb = Math.max.apply(0, x), ya = Math.min.apply(0, y), yb = Math.max.apply(0, y);
    v.cx = B / 2; v.cy = (H + 14) / 2; v.w = 0; v.s = Math.min(grenze || 60, (B - 56) / Math.max(xb - xa, 0.5), Math.max(20, H - 56) / Math.max(yb - ya, 0.5)); v.x = (xa + xb) / 2; v.y = (ya + yb) / 2 - 7 / v.s; male();
  }
  function karteZeigen() {
    var l = daten.soll.concat(daten.reg, sichtbar(AMT) ? daten.amt.punkte : []), i;
    blattZeigen(letzter, ort(letzter));
    if (!gezeigt && $("karte").clientWidth) {
      if (plan || l.length) { gezeigt = true; passe(plan ? [[bild.box[0], bild.box[1]], [bild.box[2], bild.box[3]]] : l.map(function (p) { return lokal(p.e, p.n); })); }
      else if ((i = ichLokal())) { gezeigt = true; passe([i], 9); } // noch nichts da: eigener Standort auf dem Luftbild
    }
    male();
  }
  var folgen = false, selbst = false, richt = null, nah = false, stufe = 0; // folgen: Die Karte läuft mit und zeigt dich und das Ziel. selbst: Karte von Hand bewegt. richt: Richtung zum Ziel. nah: letzter Meter, du in der Mitte. stufe: so viele m passen zwischen dich und den Rand
  var geo = new G.Geo(function () { male(); }), WEIT = 1000; // Ab dieser Entfernung in m bleibt die Übersicht stehen
  var STUFEN = [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25, 50, 100, 250, 500, 1000];
  function male() {
    if (blatt !== "karte") return;
    var f = K.flaeche($("karte")), g = f.g, o = ichLokal(), b = blick(), z = ziel ? soll(ort(letzter)) : null, q = z ? lokal(z.e, z.n) : null, d = q && o ? Math.hypot(q[0] - o[0], q[1] - o[1]) : null;
    if (!f.B) return;
    if (v.cy) v.y += (v.cy - f.H / 2) / v.s; // das Blatt darunter ändert seine Höhe, die Karte bleibt oben stehen
    v.cx = f.B / 2; v.cy = f.H / 2;
    if (d !== null && !folgen && !selbst && d <= WEIT) folgen = true;
    var mit = folgen && d !== null && tab !== "punkte" && tab !== "amtlich", oben, r = Math.min(f.B, f.H - 14) / 2 - 16, luft = false;
    if (mit) {
      nah = d <= (nah ? 1.3 : 1); oben = daten.drehen && !nah;
      if (oben) { if (d > stufe || d < stufe * 0.7) stufe = d * 1.12; } else if (!(d <= stufe && d > stufe * 0.35)) stufe = STUFEN.find(function (m) { return d <= m; }) || d;
      if (richt === null || d > (letzter.stand === "fix" ? 1 : 5)) richt = Math.atan2(q[0] - o[0], q[1] - o[1]); // ganz nah würde die Karte sonst zappeln
      var w = daten.drehen ? richt : (b || 0) * Math.PI / 180, dw = Math.atan2(Math.sin(w - v.w), Math.cos(w - v.w)); v.w = Math.abs(dw) < 0.02 ? w : v.w + dw * 0.4;
      v.cy = (f.H - 14) / 2; if (oben) { v.cy = f.H - 14 - 44; r = v.cy - 34; } // Ziel oben, du unten
      v.x = o[0]; v.y = o[1]; v.s = r / stufe;
    }
    var a0 = nullpunkt(); if (a0[0]) luft = geo.male(f, v, a0, { luft: daten.ebenen.luft !== false, flur: daten.ebenen.flur !== false });
    if (bild) bild.male(f, v, daten.ebenen, !v.w && !(mit && stufe < 5), luft);
    if (!ziel && sichtbar(AMT)) daten.amt.punkte.slice().reverse().forEach(function (p) { K.amtlich(g, K.bild(v, lokal(p.e, p.n)), p.art); });
    if (!ziel) daten.soll.forEach(function (p) { K.soll(g, K.bild(v, lokal(p.e, p.n))); }); // unterwegs nur das eine Ziel zeigen
    if (ziel && ziel.linie) K.flucht(g, f, v, ziel.linie.map(function (p) { return lokal(p[0], p[1]); }));
    daten.reg.forEach(function (p) { K.markiert(g, K.bild(v, lokal(p.e, p.n)), wahl.has(p), p.fest); });
    if (mit) {
      var ring = STUFEN.filter(function (m) { return m <= stufe * 1.001; }).pop() || stufe, rr = ring * v.s, text = ring < 1 ? komma(ring * 100, 0) + " cm" : komma(ring, ring % 1 ? 1 : 0) + " m", xt = oben ? v.cx + 34 : v.cx - rr * 0.74 - 14, yt = oben ? v.cy - rr + 14 : v.cy + rr * 0.74 + 12;
      g.lineWidth = 1; g.strokeStyle = luft ? "rgba(255,255,255,.7)" : "#9fb0bf"; [0.5, 1].forEach(function (k) { g.beginPath(); g.arc(v.cx, v.cy, rr * k, 0, 7); g.stroke(); });
      g.font = "600 14px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; if (luft) { g.lineWidth = 3; g.strokeStyle = "rgba(20,30,40,.8)"; g.strokeText(text, xt, yt); } g.fillStyle = luft ? "#fff" : "#465563"; g.fillText(text, xt, yt);
      K.nord(g, 34, 36, v.w);
    }
    if (q) {
      var y = K.bild(v, q), gruen = d !== null && letzter.stand === "fix" && d <= TREFFER;
      if (o) { var a = K.bild(v, o); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(y[0], y[1]); if (luft) { g.strokeStyle = "#fff"; g.lineWidth = 7; g.stroke(); } g.strokeStyle = gruen ? "#1f6b43" : "#d9003a"; g.lineWidth = 3.5; g.stroke(); }
      if (mit || ziel.linie) K.soll(g, y, gruen); else K.fang(g, y, ziel.art);
    }
    if (o) K.ich(g, K.bild(v, o), b === null ? null : b * Math.PI / 180 - v.w, letzter.stand === "fix");
  }
  /* Linienende antippen: dieser Punkt ist das Ziel. Linie antippen: ihre Flucht ist das Ziel. Leere Stelle: Ziel aufheben. */
  function antippen(u) {
    if (reg || tab === "punkte") return; if (tab === "status") reiter("karte");
    var tol = 24 / v.s, t = null, hatte = !!ziel || !!fertig, a = nullpunkt(); // 24 Bildpunkte: Finger statt Maus, im Planer sind es 12
    daten.soll.forEach(function (p) { var q = lokal(p.e, p.n), d = Math.hypot(q[0] - u[0], q[1] - u[1]); if (d <= tol && (!t || d < t.d)) t = { d: d, p: q, art: "end", name: p.nr + (p.bemerkung ? ", " + p.bemerkung : "") }; });
    if (!t && sichtbar(AMT)) daten.amt.punkte.forEach(function (p) { var q = lokal(p.e, p.n), d = Math.hypot(q[0] - u[0], q[1] - u[1]); if (d <= tol && (!t || d < t.d)) t = { d: d, amt: p }; });
    if (t && t.amt) return amtGehe(t.amt);
    if (!t) { // alles, was zu sehen ist: Planung, eigene Punkte, Flurstücke. Punkte vor Linien, dann das Nächste. Liegt alles aufeinander, gilt die Planung vor dem Kataster vor dem eigenen Punkt.
      var arten = { end: daten.fang.end, mitte: daten.fang.mitte, schnitt: daten.fang.schnitt, zentrum: daten.fang.zentrum, naechst: true }, m = null;
      var p = index ? index.fang(u, tol, arten, null, sichtbar) : null, k = daten.ebenen.flur !== false && v.s >= G.AB ? geo.fang(a[0] + u[0], a[1] + u[1], tol, arten, P.Index) : null;
      daten.reg.forEach(function (r) { var q = lokal(r.e, r.n), d = Math.hypot(q[0] - u[0], q[1] - u[1]); if (d <= tol && (!m || d < m.d)) m = { d: d, p: q, art: "end", name: (r.fest ? "Festpunkt " : "Punkt ") + r.nr + (r.bemerkung ? ", " + r.bemerkung : "") }; });
      if (k) { k.kataster = true; k.name += k.art === "naechst" ? ", Flucht" : k.art === "end" ? " Ecke" : ", " + P.artText(k.art); k.p = lokal(k.p[0], k.p[1]); }
      [p, k, m].forEach(function (x, i) { if (!x) return; x.rang = (x.art === "naechst" ? 1e6 : 0) + x.d + i * 0.1; if (!t || x.rang < t.rang) t = x; });
    }
    zielWeg(); melden(t || hatte ? "" : "Hier ist keine Linie. Näher heranzoomen und genau antippen. Für eine freie Stelle lange drücken.");
    if (!t) return;
    if (t.art === "naechst") gehe(t.kataster ? { name: t.name, linie: t.linie, kataster: true } : { name: t.o.name + ", Flucht", linie: [t.seg.a, t.seg.b].map(function (p) { return [a[0] + p[0], a[1] + p[1]]; }) });
    else gehe({ name: t.name || t.o.name + (t.art !== "end" ? ", " + P.artText(t.art) : t.o.p.length > 1 ? (t.o.zu ? " Ecke " : " Punkt ") + (t.ecke + 1) : ""), e: a[0] + t.p[0], n: a[1] + t.p[1], art: t.art, kataster: t.kataster });
    var z = soll(ort(letzter)); einpassen([t.p, lokal(z.e, z.n)]);
  }
  /* Lange drücken: freie Stelle als Ziel, etwa ein Schacht im Luftbild. Genauer als Finger und Luftbild ist sie nicht. */
  function frei(u) {
    if (reg || tab === "punkte") return; if (tab !== "karte" && tab !== "reg") reiter("karte");
    var a = nullpunkt(), g = Math.max(0.3, 10 / v.s); if (!a[0]) return;
    zielWeg(); melden(""); if (navigator.vibrate) navigator.vibrate(40);
    gehe({ name: "Freie Stelle", e: a[0] + u[0], n: a[1] + u[1], art: "end", etwa: g <= 0.9 ? Math.ceil(g * 10) * 10 + " cm" : Math.ceil(g) + " m" }); einpassen([u]);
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
    fertig = null; folgen = selbst = false; stufe = 0; richt = null; nah = false;
    zeigen(letzter);
  }
  function zielWeg() { ziel = fertig = null; folgen = false; v.w = 0; ansicht(davor); davor = null; zeigen(letzter); }
  function vonHand() { folgen = false; selbst = true; punkteSicht = null; v.w = 0; } // Karte selbst bewegt: läuft erst mit „Mein Standort“ wieder mit
  $("standort").onclick = function () { var o = ichLokal(); if (!o) return melden("Noch keine Position."); v.x = o[0]; v.y = o[1]; v.s = Math.max(v.s, 8); selbst = false; stufe = 0; male(); };
  $("ebenen").onclick = function () {
    function zeile(ziel, k, text, klasse, zeichen) {
      var l = document.createElement("label"), i = document.createElement("input"), f = document.createElement("span");
      l.className = "wahl"; i.type = "checkbox"; i.checked = ziel[k] !== false; i.onchange = function () { ziel[k] = i.checked; sichern(); male(); };
      f.className = klasse; f.textContent = zeichen || ""; f.setAttribute("aria-hidden", "true"); l.append(i, f, text); return l;
    }
    $("ebenenListe").replaceChildren.apply($("ebenenListe"), [zeile(daten.ebenen, "luft", "Luftbild", "farbe luft"), zeile(daten.ebenen, "flur", "Flurstücke", "farbe flur")].concat(P.EBENEN.filter(function (e) { return plan && plan.objekte.some(function (o) { return o.eb === e[0]; }); }).map(function (e) { return zeile(daten.ebenen, e[0], e[1], "farbe " + e[0]); }), daten.amt.punkte.length ? [zeile(daten.ebenen, AMT.eb, "Amtliche Festpunkte", "farbe amtlich")] : [], [zeile(daten, "drehen", "Karte zum Ziel drehen", "fangzeichen", "↑"), zeile(daten, "kompass", "Kompass nutzen", "fangzeichen", "➤")]));
    setze("geoText", (geo.fehler ? "Luftbild oder Flurstücke sind gerade nicht erreichbar. " : "") + "Luftbild und Flurstücke: Geobasis NRW. Nur zur Orientierung, keine amtliche Grenzanzeige.");
    $("planWeg").hidden = !plan && !daten.soll.length;
    $("fangListe").replaceChildren.apply($("fangListe"), P.FANG.slice(0, 4).map(function (f) { return zeile(daten.fang, f[0], f[1], "fangzeichen", f[2]); }));
    $("planHinweise").replaceChildren.apply($("planHinweise"), (plan ? plan.hinweise : []).map(function (h) { var p = document.createElement("p"); p.textContent = h; return p; }));
    $("anzeige").showModal();
  };
  $("anzeigeZu").onclick = function () { $("anzeige").close(); };
  $("planWeg").onclick = function () { $("anzeige").close(); fragen("Planung vom Handy entfernen? Gemessene Punkte bleiben.", "Entfernen", function () { H.planAblegen(""); daten.soll = []; sichern(); planSetzen(null); zeige("karte"); }); };
  K.bedienen($("karte"), v, vonHand, male, antippen, frei);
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
  /* Abweichung zur zweiten, von vorn gerechneten Lösung. Das ist eine Kontrolle, kein Vergleich mit einem bekannten Punkt. */
  function kontrollText(lage, hoch) { return "Lage " + komma(lage * 100, 1) + " cm, Höhe " + komma(hoch * 100, 1) + " cm"; }
  function koordText(p, n) { return "R " + zahlText(p.e, n) + " · H " + zahlText(p.n, n); }
  /* Eine schmale Zeile: Pfeil, Entfernung, Richtung und gemessene Höhe. Beim Registrieren steht hier die Rückmeldung. */
  function blattZeigen(s, o) {
    var fix = s.stand === "fix", schlecht = R.kontrolle(s, daten.einst) === "schlecht", b = blick(), art = "", icon = "pfeil", dreh = 0, gross = "", name = "", text = "", h = "";
    if (fertig && ziel && o && Math.hypot(o.e - fertig.e, o.n - fertig.n) > 0.3) fertig = null; // auf der Flucht weitergegangen
    function teil(m, plus, minus) { return strecke(m) + " " + (m >= 0 ? plus : minus); }
    if (reg) { art = "gelb"; icon = "uhr"; gross = "Stehen bleiben"; name = reg.fest ? "Festpunkt " + reg.nr : "Punkt " + reg.nr; text = reg.text; }
    else if (fertig && fertig.durch) { art = "gelb"; icon = "uhr"; gross = "Nicht gespeichert"; name = "Die zwei Messungen passen nicht zusammen"; text = fertig.durch; }
    else if (fertig) { art = "gruen"; icon = "haken"; gross = "Weitergehen"; name = (fertig.fest ? "Festpunkt " : "Punkt ") + fertig.nr + " gespeichert"; text = [fertig.fest ? "Beide Messungen: Lage " + komma(fertig.lage * 100, 1) + " cm, Höhe " + komma(fertig.hoehe * 100, 1) + " cm Unterschied" : "", fertig.neben ? neben(fertig) : ""].filter(Boolean).join(". "); h = koordText(fertig, 3) + (hoehe(fertig) === null ? "" : "\nHöhe NHN " + zahlText(hoehe(fertig), 3) + " m") + (fertig.fest ? "" : "\nKontrolle: " + kontrollText(fertig.lage, fertig.hoehe)); }
    else if (ziel) {
      var w = o ? R.weg(o, soll(o), b) : null; name = ziel.name; h = (X ? "" : koordText(soll(o), ziel.grob ? 0 : ziel.etwa ? 1 : 3)) + (ziel.etwa ? "\nAus der Karte, nur auf etwa " + ziel.etwa + " genau" : "") + (ziel.kataster ? "\nKeine amtliche Grenzanzeige" : "");
      if (!w) { art = "gelb"; icon = "uhr"; gross = "–"; text = "Keine Position"; }
      else {
        var da = fix && !schlecht && w.abstand <= TREFFER && !ziel.grob;
        art = da ? "gruen" : fix && !schlecht ? "" : "gelb"; gross = strecke(w.abstand); if (da) icon = "haken"; else dreh = b === null ? Math.atan2(w.ost, w.nord) - v.w : Math.atan2(w.rechts, w.vor); // ohne Kompass wie auf der Karte
        text = !fix ? "Kein FIX, noch ungenau" : schlecht ? "Kontrolle weicht ab, bitte warten" : b !== null ? teil(w.vor, "vor", "zurück") + ", " + teil(w.rechts, "rechts", "links") : teil(w.nord, "N", "S") + ", " + teil(w.ost, "O", "W");
        if (X && da && tab === "karte" && X.auf !== ziel) { X.auf = ziel; setTimeout(function () { if (ziel && tab === "karte" && !reg) reiter("reg"); }, 0); } // am Punkt: Messen gleich anbieten, einmal je Ziel
        if (ziel.grob && w.abstand <= 3) text = "Hier suchen, Lage nur auf Meter bekannt";
      }
    }
    $("ziel").hidden = !gross || tab === "punkte" || tab === "amtlich" || tab === "status"; $("status").hidden = tab !== "status"; $("amtlich").hidden = tab !== "amtlich"; if (tab === "amtlich") amtWeiten(); $("ziel").className = "ziel " + art + (reg || fertig ? " misst" : "");
    if (gross) { Z.setze($("zielIcon"), icon); $("zielIcon").style.transform = "rotate(" + dreh + "rad)"; setze("abstand", gross); setze("zielName", name); setze("richtung", text); setze("koord", h.trim()); $("zielZu").hidden = !X && tab === "reg" && !reg; $("zielZu").setAttribute("aria-label", reg ? "Abbrechen" : "Ziel aufheben"); }
    $("regForm").hidden = tab !== "reg" || !!reg; $("punkte").hidden = tab !== "punkte";
    $("balken").hidden = !(reg && reg.fest); if (reg && reg.fest) $("balken").value = Math.round((reg.messung.ergebnisse.length + reg.messung.anteil()) * 50);
    if (tab === "reg") {
      festZeigen(); var k = R.kontrolle(s, daten.einst);
      setze("genau", !fix ? "Genauigkeit: noch kein FIX" : k === "offen" ? "Genauigkeit: Kontrolle läuft noch" : "Genauigkeit laut Kontrolle: " + kontrollText(s.probeLage, s.probeHoehe)); $("genau").className = "klein" + (k === "gut" ? " gut" : "");
    }
    $("ohnePlan").hidden = tab !== "karte" || !!gross || !!plan || daten.soll.length + daten.reg.length + daten.amt.punkte.length > 0; $("leiste").hidden = tab === "reg";
    $("griff").hidden = !!reg; $("karteBlatt").hidden = $("ohnePlan").hidden && $("ziel").hidden && tab === "karte" && !$("karteHinweis").textContent;
    $("tabPunkte").setAttribute("aria-pressed", tab === "punkte");
    $("zahl").hidden = !daten.reg.length; setze("zahl", String(daten.reg.length));
    $("tabs").hidden = wahl.size > 0; $("wahlLeiste").hidden = !wahl.size; setze("wahlZahl", wahl.size + " gewählt");
    if (X) X.nach({ tab: tab, misst: !!reg, fertig: !!fertig, ziel: !!ziel, zahl: daten.reg.length, wahl: wahl.size, nr: nummer(), stand: s });
  }
  $("zielZu").onclick = function () { if (reg) regAbbruch(); else if (fertig && ziel) { fertig = null; zeigen(letzter); } else { zielWeg(); if (X && tab === "reg") reiter("karte"); } };
  /* Für den Rahmen im Baufeldplaner */
  if (X) window.rtkSteuer = { reiter: reiter, melden: melden, punkte: function () { daten.reg = JSON.parse(H.laden()).reg; wahl.clear(); if (tab === "punkte") regTafel.zeigen(); zeigen(letzter); } };
  /* Nur zum Prüfen: Bildstelle zu Koordinaten */
  window.rtkBild = function (e, n) { return K.bild(v, lokal(e, n)); };
  /* Nur für die Webseite: Das Beispiel geht von selbst auf das gewählte Ziel zu */
  window.rtkZiel = function () { return blatt === "karte" && ziel && !reg && !fertig ? soll(ort(letzter)) : null; };

  /* ---------- Messen: bis die Lage sicher ist, dann melden, dass es weitergehen kann ----------
     Schalter aus: kurzes Mittel, gesichert durch die mitlaufende Kontrolle. Schalter an: Festpunkt aus zwei Messungen, die jede von vorn rechnen. */
  var reg = null, fertig = null, fest = false;
  function nummer() { return R.nummer($("pNr").value || daten.nr, daten.reg.map(function (p) { return p.nr; })); }
  $("pNr").oninput = function () { this.value = this.value.replace(/\D/g, ""); festZeigen(); };
  function festZeigen() {
    $("fest").setAttribute("aria-checked", fest); setze("festText", fest ? "Zwei getrennte Messungen mit Vergleich, einige Minuten. Für eine Stationierung mindestens drei, weit auseinander." : "Aus: Absteckpunkt, rund 3 Sekunden ruhig halten");
    setze("regText", (fest ? "Festpunkt " : "Punkt ") + nummer() + " messen"); Z.setze($("regIcon"), fest ? "fp" : "reg");
  }
  $("fest").onclick = function () { fest = !fest; festZeigen(); };
  function regAbbruch() { if (reg && reg.fest) H.neuRechnen(true); reg = null; zeigen(letzter); }
  $("pNr").onfocus = $("pBez").onfocus = function () { this.select(); };
  $("pBez").oninput = function () { daten.bez = this.value; };
  $("regForm").onsubmit = function (ev) {
    ev.preventDefault(); $("pNr").blur(); $("pBez").blur(); fertig = null; melden("");
    if (ziel) selbst = false;
    reg = { kurz: new R.Kurz(), seit: Date.now(), text: "", nr: nummer(), fest: fest }; if (fest) reg.messung = new R.Messung(daten.einst, function () { return H.neuRechnen(false); });
    registrieren(letzter); zeigen(letzter);
  };
  function registrieren(s) {
    var k = R.kontrolle(s, daten.einst);
    if (blatt !== "karte") return regAbbruch();
    if (reg.fest) return festpunkt(s);
    reg.kurz.nimm(s);
    if (reg.kurz.fertig || k === "schlecht") {
      if (reg.kurz.fertig && k === "gut") return registriert(reg.kurz.fertig, s);
      reg.kurz = new R.Kurz(); // die Lage bis zur bestandenen Kontrolle immer wieder frisch mitteln
    }
    reg.text = s.stand !== "fix" ? "Wartet auf FIX" : k === "schlecht" ? "Kontrolle weicht ab, rechnet neu: " + kontrollText(s.probeLage, s.probeHoehe) : k === "offen" ? "Kontrolle läuft noch" : "Messung läuft";
    if (Date.now() - reg.seit > 90000) reg.text += ". Mehr freier Himmel hilft.";
  }
  function festpunkt(s) {
    var m = reg.messung, zweite, e; m.nimm(s); e = m.fertig;
    if (e) {
      H.neuRechnen(true);
      if (e.geprueft) return registriert({ e: e.e, n: e.n, h: e.h + e.antenne }, { probeLage: e.lage, probeHoehe: e.hoehe, satelliten: e.satelliten });
      reg = null; fertig = { e: e.e, n: e.n, durch: "Unterschied Lage " + komma(e.lage * 100, 1) + " cm, Höhe " + komma(e.hoehe * 100, 1) + " cm. Noch einmal messen, wenn möglich mit mehr freiem Himmel." };
      if (navigator.vibrate) navigator.vibrate(600); return;
    }
    zweite = m.ergebnisse.length === 1;
    reg.text = (zweite ? "2 von 2, Kontrolle: " : "1 von 2: ") + (m.dauert() > 300 ? "Seit 5 Minuten kein ruhiger FIX. Mehr Abstand zu Fassaden und Bäumen hilft." : m.fixSeit === null ? "rechnet von vorn, wartet auf FIX" : "Werte werden gemittelt");
  }
  function registriert(m, s) {
    var o = { e: m.e, n: m.n }, p = { nr: reg.nr, bemerkung: daten.bez.trim() || (ziel ? ziel.bez || ziel.name : ""), e: m.e, n: m.n, h: m.h - daten.einst.antenne, lage: s.probeLage, hoehe: s.probeHoehe, zeit: new Date().toISOString(), neben: ziel ? { m: R.weg(o, soll(o)).abstand, linie: !!ziel.linie } : null }, amt = ziel ? ziel.amt : null;
    if (reg.fest) { p.fest = true; p.antenne = daten.einst.antenne; p.satelliten = s.satelliten; amt = amt || daten.amt.punkte.filter(function (a) { return a.art === "lage" && Math.hypot(a.e - p.e, a.n - p.n) < 1; })[0]; } // auf einem amtlichen Punkt gemessen
    if (amt) p.neben = Object.assign(p.neben || {}, { text: amtVergleich(amt, p) });
    daten.reg.push(p); reg = null; daten.nr = R.nummer(p.nr, daten.reg.map(function (q) { return q.nr; })); sichern();
    tab = "karte"; // klappt nach jedem Punkt wieder zu
    if (!ziel || !ziel.linie) zielWeg(); // Punkt erledigt: zurück zur Übersicht. Eine Flucht bleibt für den nächsten Punkt gewählt.
    fertig = p;
    if (navigator.vibrate) navigator.vibrate([150, 100, 150]);
  }
  function neben(p) { return p.neben.text || strecke(p.neben.m) + " daneben"; }

  /* ---------- Punkteliste ---------- */
  var regTafel = new Tafel({ liste: "reg", id: "reg", zahl: true, melden: melden, offen: function () { return tab === "punkte"; }, neu: function () { zeigen(letzter); }, zusatz: function (p) { return [p.fest ? vonHandGeaendert(p) ? "Festpunkt, von Hand geändert" : "Festpunkt, " + R.pruefwort(p).replace(/\D/g, "") + " cm" : "", p.neben && p.neben.text && !vonHandGeaendert(p) ? p.neben.text : "", !p.fest && typeof p.lage === "number" && typeof p.hoehe === "number" && !vonHandGeaendert(p) ? "Kontrolle " + R.pruefwort(p).replace(/\D/g, "") + " cm" : ""].filter(Boolean).join(". "); } }), wahl = regTafel.wahl;
  $("punkteZu").onclick = function () { reiter("karte"); };
  $("wahlWeg").onclick = function () { wahl.clear(); regTafel.neu(); };
  $("wahlZeigen").onclick = function () { $("karteBlatt").classList.remove("hoch"); passe(regTafel.gewaehlt().map(function (p) { return lokal(p.e, p.n); }), 30); };
  $("wahlLoeschen").onclick = function () { regTafel.loeschen(); };
  $("regTeilen").onclick = function () { teilen(daten.reg, melden); };
  $("wahlTeilen").onclick = function () { teilen(regTafel.gewaehlt(), melden); };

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
    if (tab === "amtlich") return reiter("karte"); else reiter("amtlich");
    karteZeigen(); amtZeigen(); var o = amtOrt(), a = daten.amt;
    if (!a.zeit || o && !o.mitte && Math.hypot(o.e - a.e, o.n - a.n) > a.r / 2) amtSuchen(1000); // zuletzt woanders gesucht
  }
  $("amtRund").onclick = amtOeffnen;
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
    if (a.art === "hoehe") { var h = hoehe(p); if (h === null) return "Für den Höhenvergleich außerhalb von NRW fehlt die Geoidhöhe"; return "Festpunkt liegt " + mass(a.nhn - h) + (a.nhn >= h ? " höher" : " tiefer") + " als dein Punkt"; }
    var t = "Lage " + mass(Math.hypot(p.e - a.e, p.n - a.n)) + " daneben"; if (typeof a.hell !== "number") return t;
    return t + ", Höhe " + mass(p.h - a.hell) + (p.h >= a.hell ? " höher" : " tiefer");
  }

  /* ---------- Einstellungen ---------- */
  $("auf").onclick = function () {
    var e = daten.einst, z = JSON.parse(H.zugang() || "null");
    setze("zugStand", z ? "Bei SAPOS angemeldet als " + z.benutzer + "." : "Nicht bei SAPOS angemeldet."); $("zugWeg").hidden = !z;
    $("eAnt").value = komma(e.antenne, 3); $("eGeo").value = e.geoid === null ? "" : komma(e.geoid, 3); var hier = ort(letzter), g = hier && e.geoid === null ? geoidhoehe(hier) : null; $("eGeo").placeholder = g === null ? "automatisch" : "automatisch, hier " + komma(g, 3);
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
    melden(""); if (tab === "punkte") regTafel.zeigen(); zeigen(letzter); $("einst").close();
  };

  /* ---------- Takt ---------- */
  function takt() {
    try { letzter = JSON.parse(H.stand()); } catch (x) { letzter = {}; }
    if (X && letzter.einst) Object.assign(daten.einst, letzter.einst); // Antenne und Grenzwerte gelten so, wie sie in der App stehen
    merken(letzter);
    if (vonSelbst && tab === "status" && letzter.stand === "fix") reiter("karte");
    if (reg) registrieren(letzter);
    zeigen(letzter); rufTakt();
  }
  document.querySelectorAll("[data-ic]").forEach(function (e) { Z.setze(e, e.dataset.ic, true); });
  try { var alterPlan = H.planLaden(); if (alterPlan) planSetzen(P.ausDatei(alterPlan)); } catch (x) { melden(X ? /nichts zum Abstecken/.test(x.message) ? "" : x.message : "Die gespeicherte Planung ist nicht lesbar."); }
  H.grenzen(daten.einst.grenzeLage, daten.einst.grenzeHoehe);
  takt();
  if (H.gerufen()) { if (H.zugang()) beginnen(); rufBeginnen(); } else if (H.zugang()) beginnen(); else anmelden();
  setInterval(takt, 500);
  setInterval(function () { if (blatt === "karte" && ziel && tab !== "punkte") { blattZeigen(letzter, ort(letzter)); male(); } }, 100); // Pfeil folgt dem Kompass
})();
