/* Rechnen ohne Anzeige: Umrechnung nach UTM, Ablauf einer Messung, Punktdatei PRHZB. */
(function (welt) {
  "use strict";

  /* ETRS89 geografisch nach UTM, Zone 32 (Krüger-Reihe, GRS80) */
  function utm(breite, laenge) {
    var a = 6378137, f = 1 / 298.257222101, n = f / (2 - f), n2 = n * n, n3 = n2 * n;
    var A = a / (1 + n) * (1 + n2 / 4 + n2 * n2 / 64);
    var al = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16, 13 * n2 / 48 - 3 * n3 / 5, 61 * n3 / 240];
    var p = breite * Math.PI / 180, l = (laenge - 9) * Math.PI / 180, e = Math.sqrt(f * (2 - f));
    var t = Math.sinh(Math.atanh(Math.sin(p)) - e * Math.atanh(e * Math.sin(p)));
    var xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t)), E = eta, N = xi;
    for (var j = 1; j <= 3; j++) {
      E += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
      N += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    }
    return { e: 500000 + 0.9996 * A * E, n: 0.9996 * A * N };
  }

  /* Umkehrung von utm: Breite und Länge in Grad, auf 0,1 mm */
  function geo(e, n) {
    var b = n / 111250, l = 9 + (e - 500000) / (111320 * Math.cos(b * Math.PI / 180));
    for (var i = 0; i < 6; i++) { var u = utm(b, l); b += (n - u.n) / 111250; l += (e - u.e) / (111320 * Math.cos(b * Math.PI / 180)); }
    return { breite: b, laenge: l };
  }

  var VORGABE = { antenne: 1.802, geoid: null, grenzeLage: 0.03, grenzeHoehe: 0.05, dauer: 30, werte: 10, streuung: 0.02 };

  function mittel(w) {
    var m = { e: 0, n: 0, h: 0 };
    w.forEach(function (x) { m.e += x.e / w.length; m.n += x.n / w.length; m.h += x.h / w.length; });
    m.streuung = 0;
    w.forEach(function (x) { m.streuung = Math.max(m.streuung, Math.hypot(x.e - m.e, x.n - m.n), Math.abs(x.h - m.h)); });
    return m;
  }

  /* Eine Messung besteht aus zwei unabhängigen Läufen. Jeder Lauf beginnt die Berechnung von vorn:
     Das ist nach dem Umsetzen der Station nötig, und ein falscher FIX fällt beim Vergleich auf.
     neuRechnen() startet die Berechnung neu und liefert die Nummer des Laufs. */
  function Messung(einstellung, neuRechnen) {
    this.o = Object.assign({}, VORGABE, einstellung);
    this.neuRechnen = neuRechnen;
    this.ergebnisse = [];
    this.satelliten = 99;
    this.fertig = null;
    this._lauf();
  }
  Messung.prototype._lauf = function () {
    this.lauf = this.neuRechnen();
    this.beginn = this.epoche = null;
    this.fixSeit = null;
    this.liste = [];
  };
  Messung.prototype.nimm = function (s) {
    if (this.fertig || s.lauf !== this.lauf || s.stand === "keine" || s.epoche === this.epoche) return;
    var luecke = this.epoche !== null && s.epoche - this.epoche > 5;
    this.epoche = s.epoche;
    if (this.beginn === null) this.beginn = s.epoche;
    if (luecke || s.stand !== "fix") { this.liste = []; this.fixSeit = null; }
    if (s.stand !== "fix") return;
    if (this.fixSeit === null) this.fixSeit = s.epoche;
    var u = utm(s.breite, s.laenge);
    this.liste.push({ e: u.e, n: u.n, h: s.hoehe });
    if (this.liste.length > this.o.werte) this.liste.shift();
    this.satelliten = Math.min(this.satelliten, s.satelliten);
    if (this.liste.length < this.o.werte || s.epoche - this.beginn < this.o.dauer) return;
    var m = mittel(this.liste);
    if (m.streuung > this.o.streuung) return; // noch unruhig, weiter messen
    this.ergebnisse.push(m);
    if (this.ergebnisse.length < 2) { this._lauf(); return; }
    this._vergleich();
  };
  Messung.prototype._vergleich = function () {
    var a = this.ergebnisse[0], b = this.ergebnisse[1];
    var lage = Math.hypot(a.e - b.e, a.n - b.n), hoehe = Math.abs(a.h - b.h);
    this.fertig = {
      e: (a.e + b.e) / 2, n: (a.n + b.n) / 2, h: (a.h + b.h) / 2 - this.o.antenne, antenne: this.o.antenne,
      lage: lage, hoehe: hoehe, satelliten: this.satelliten,
      geprueft: lage <= this.o.grenzeLage && hoehe <= this.o.grenzeHoehe
    };
  };
  /* Fortschritt eines Laufs von 0 bis 1 */
  Messung.prototype.anteil = function () {
    if (this.beginn === null) return 0;
    return Math.min(1, (this.epoche - this.beginn) / this.o.dauer) * 0.5 + this.liste.length / this.o.werte * 0.5;
  };
  Messung.prototype.dauert = function () { return this.beginn === null ? 0 : this.epoche - this.beginn; };

  /* Punkt beim Abstecken: kurzes Mittel, ohne die Berechnung neu zu beginnen. Verliert die Station den FIX, beginnt es von vorn. */
  function Kurz(dauer) { this.dauer = dauer || 3; this.liste = []; this.beginn = this.epoche = null; this.folge = -1; this.fertig = null; }
  Kurz.prototype.nimm = function (s) {
    if (this.fertig || s.epoche === this.epoche) return;
    if (s.stand !== "fix" || s.folge !== this.folge || this.epoche !== null && s.epoche - this.epoche > 5) { this.liste = []; this.beginn = null; }
    this.epoche = s.epoche; this.folge = s.folge;
    if (s.stand !== "fix") return;
    if (this.beginn === null) this.beginn = s.epoche;
    var u = utm(s.breite, s.laenge); this.liste.push({ e: u.e, n: u.n, h: s.hoehe, t: s.epoche });
    var ab = s.epoche - this.dauer; this.liste = this.liste.filter(function (x, i, l) { return x.t >= ab - 1e-6 || i >= l.length - 3; }); // mindestens drei Werte, auch wenn die Station langsam sendet
    if (this.liste.length < 3 || s.epoche - this.beginn < this.dauer) return;
    var m = mittel(this.liste); if (m.streuung <= VORGABE.streuung) this.fertig = m; // sonst wird der Stab noch bewegt
  };

  /* Stand der mitlaufenden Kontrolle: "gut", "schlecht" oder "offen" (noch keine oder zu alt) */
  function kontrolle(s, einst) {
    if (s.stand !== "fix" || !s.proben || s.probeAlter > 180) return "offen";
    return s.probeLage <= einst.grenzeLage && s.probeHoehe <= einst.grenzeHoehe ? "gut" : "schlecht";
  }

  /* Für die Punktdatei: ASCII, keine Leerzeichen */
  function wort(s) {
    var um = { "ä": "ae", "ö": "oe", "ü": "ue", "Ä": "Ae", "Ö": "Oe", "Ü": "Ue", "ß": "ss" };
    return String(s).trim().replace(/[äöüÄÖÜß]/g, function (c) { return um[c]; }).replace(/\s+/g, "_").replace(/[^A-Za-z0-9_.+-]/g, "_");
  }
  function pruefwort(p) { return "geprueft_" + Math.max(1, Math.ceil(Math.max(p.lage, p.hoehe) * 100 - 1e-6)) + "cm"; }

  /* Punktnummer Rechtswert Hochwert Z Bemerkung (bei Festpunkten mit Prüfvermerk), getrennt durch ein Leerzeichen, ohne Kopfzeile */
  function prhzb(punkte, geoid) { // geoid: fester Wert oder Funktion je Punkt. Von Hand geänderte Koordinaten gelten nie als geprüft.
    return punkte.map(function (p) {
      var u = typeof geoid === "function" ? geoid(p) : geoid; if (typeof u !== "number" || !isFinite(u)) throw new Error("Geoidhöhe fehlt");
      var b = [p.bemerkung ? wort(p.bemerkung) : "", p.hand && Object.keys(p.hand).length ? "von_Hand" : p.fest ? pruefwort(p) : ""].filter(Boolean).join("_");
      return [wort(p.nr), p.e.toFixed(3), p.n.toFixed(3), (p.h - u).toFixed(3), b].filter(Boolean).join(" ") + "\r\n";
    }).join("");
  }

  /* „1,802“ oder „1.802“ in eine Zahl, sonst null */
  function zahl(s) { s = String(s).trim().replace(",", "."); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; }

  /* Punktdatei PRHZB lesen: Punktnummer Rechtswert Hochwert Z Bemerkung. Trennzeichen Leerzeichen, Tabulator oder Strichpunkt.
     Z darf fehlen. Unbrauchbare Zeilen werden gemeldet und nie geraten. */
  function lesen(text) {
    var punkte = [], fehler = [], da = {};
    String(text).replace(/^\uFEFF/, "").split(/\r\n|\r|\n/).forEach(function (z, i) {
      z = z.trim(); if (!z) return;
      var t = z.split(/\s*;\s*|\s+/), p = { nr: t[0], e: zahl(t[1] || ""), n: zahl(t[2] || ""), z: zahl(t[3] || ""), bemerkung: "" };
      p.bemerkung = t.slice(p.z === null ? 3 : 4).join(" ").trim();
      if (p.e >= 32e6 && p.e < 33e6) p.e = Math.round((p.e - 32e6) * 1e6) / 1e6; // Rechtswert mit vorangestellter Zone 32
      var g = pruefe(p);
      if (g) fehler.push("Zeile " + (i + 1) + ": " + g); else if (da["_" + p.nr]) fehler.push("Zeile " + (i + 1) + ": Punktnummer " + p.nr + " doppelt");
      else { da["_" + p.nr] = 1; punkte.push(p); }
    });
    return { punkte: punkte, fehler: fehler };
  }
  /* grober Rahmen von Deutschland in UTM 32 */
  function pruefe(p) {
    if (!p.nr) return "Punktnummer fehlt";
    if (p.e === null || p.n === null) return "Koordinaten nicht lesbar";
    if (p.n > 1e5 && p.n < 1e6 && p.e > 5e6) return "Rechtswert und Hochwert vertauscht";
    if (p.e < 2.5e5 || p.e > 9.5e5 || p.n < 5.2e6 || p.n > 6.15e6) return "liegt nicht in UTM Zone 32";
    return "";
  }

  /* Weg vom Istpunkt zum Sollpunkt. kurs: Blickrichtung in Grad von Nord im Uhrzeigersinn oder null */
  function weg(ist, soll, kurs) {
    var de = soll.e - ist.e, dn = soll.n - ist.n, w = (kurs || 0) * Math.PI / 180;
    return { ost: de, nord: dn, abstand: Math.hypot(de, dn), vor: dn * Math.cos(w) + de * Math.sin(w), rechts: de * Math.cos(w) - dn * Math.sin(w) };
  }

  /* Punktnummer: immer eine Zahl. Ist sie vergeben, die nächste freie. */
  function nummer(text, belegt) {
    var n = parseInt(String(text).replace(/\D/g, "").slice(0, 9), 10) || 1, da = new Set(belegt);
    while (da.has(String(n))) n++;
    return String(n);
  }

  var alles = { utm: utm, geo: geo, Messung: Messung, Kurz: Kurz, kontrolle: kontrolle, prhzb: prhzb, pruefwort: pruefwort, wort: wort, zahl: zahl, nummer: nummer, lesen: lesen, pruefe: pruefe, weg: weg, VORGABE: VORGABE };
  if (typeof module === "object" && module.exports) module.exports = alles; else welt.Rechnen = alles;
})(this);
