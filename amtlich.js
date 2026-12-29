/* Amtliche Festpunkte aus AFIS NRW (www.afis.nrw.de, Geobasis NRW, Datenlizenz Deutschland Zero 2.0).
   AFIS hat keinen eigenen Datendienst. Deshalb wird das Auskunftsformular Schritt für Schritt ausgefüllt, wie von Hand.
   holen(seite, felder) lädt eine Seite und liefert ihren Text; felder ist null oder der Inhalt des Formulars. */
(function (welt) {
  "use strict";
  var M = "ctl00$MainContent$", ANZAHL = 30;
  function klar(s) { return s.replace(/&#(\d+);/g, function (a, n) { return String.fromCharCode(n); }).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&"); }
  function merkmal(t, n) { var m = new RegExp("(?:^|\\s)" + n + '="([^"]*)"').exec(t); return m ? klar(m[1]) : null; }

  /* Alle Felder, wie der Browser sie abschicken würde */
  function felder(html) {
    var d = {};
    html.replace(/<input\b([^>]*)>/g, function (a, t) {
      var n = merkmal(t, "name"), art = merkmal(t, "type"), wahl = art === "radio" || art === "checkbox";
      if (n && art !== "submit" && art !== "button" && !(wahl && !/\schecked\b/.test(t))) d[n] = merkmal(t, "value") || (art === "checkbox" ? "on" : "");
    });
    html.replace(/<select\b([^>]*)>([\s\S]*?)<\/select>/g, function (a, t, i) {
      var n = merkmal(t, "name"), o = i.match(/<option\b[^>]*>/g) || [], w = o.filter(function (x) { return /\sselected\b/.test(x); })[0] || o[0];
      if (n) d[n] = w ? merkmal(w, "value") || "" : "";
    });
    html.replace(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/g, function (a, t, i) { var n = merkmal(t, "name"); if (n) d[n] = klar(i.trim()); });
    return d;
  }

  /* Höhenfestpunkte: Textliste mit festen Spalten. Lage nur auf Meter, deshalb nur zum Finden. */
  var HART = { 221: "Mauerbolzen, waagerecht", 222: "Mauerbolzen, senkrecht", 223: "Höhenmarke", 231: "Pfeilerbolzen, waagerecht", 280: "Marke besonderer Ausführung", 285: "Höhentafel" };
  function hoehen(text) {
    var l = [];
    text.split(/\r?\n/).forEach(function (z) {
      var m = /^(\d{10}) (\d) \d \S 170 +(-?\d+,\d+) +(\d{4}) .* (\d{3}) (.{30}) 32(\d{6}) (\d{7})/.exec(z); // 170: DHHN2016
      if (m && m[2] === "0") l.push({ art: "hoehe", nr: m[1], name: name(m[6]), marke: HART[m[5]] || "Vermarkung " + m[5], e: Number(m[7]), n: Number(m[8]), nhn: Number(m[3].replace(",", ".")), jahr: m[4] });
    });
    return l;
  }
  function name(s) { return s.trim().replace(/,(?=\S)/g, ", "); }

  /* Liste aller Lagefestpunkte im Ausschnitt: nur Nummern und Koordinaten ETRS89/UTM (Lagestatus 489) */
  function lagen(text) {
    var l = [];
    text.split(/\r?\n/).forEach(function (z) { var m = /^1 +(\d{10}) +32(\d{6}\.\d+) +(\d{7}\.\d+) +LST= *489,/.exec(z); if (m) l.push({ nr: m[1], e: Number(m[2]), n: Number(m[3]) }); });
    return l;
  }

  /* Schlüssel AX_Marke und AX_Genauigkeitsstufe_Punktort aus dem GeoInfoDok */
  var MARKE = { 1100: "Stein", 1111: "Lochstein", 1200: "Rohr", 1210: "Eisenrohr", 1230: "Drainrohr", 1300: "Bolzen oder Nagel", 1310: "Bolzen", 1320: "Nagel", 1400: "Meißelzeichen", 1410: "Bohrloch", 1630: "Platte", 1800: "Pfeiler", 2110: "Stein, darunter Platte", 2111: "Stein", 2140: "Plattformbolzen", 2150: "Turmbolzen", 2160: "Leuchtbolzen", 2161: "Schraube", 2162: "Messingmarke", 2170: "Bolzen", 2210: "Plattformbolzen", 2220: "Turmbolzen", 2770: "Meißelzeichen", 3200: "Mauerbolzen", 3210: "Mauerbolzen, waagerecht", 3220: "Mauerbolzen, senkrecht", 9998: "Vermarkung nicht bekannt" };
  var STUFE = { "0900": 0.001, 1000: 0.002, 1100: 0.005, 1200: 0.01, 1300: 0.015, 2000: 0.02, 2050: 0.025, 2100: 0.03, 2200: 0.06, 2300: 0.1, 2400: 0.2, 3000: 0.3, 3100: 0.6, 3200: 1, 3300: 5 };
  function marke(k) { return MARKE[k] || (/^29|^30/.test(k) ? "Platte, unterirdisch" : /^28/.test(k) ? "Turmspitze" : /^11/.test(k) ? "Stein" : /^12/.test(k) ? "Rohr" : "Vermarkung " + k); }

  /* Einzelheiten der Lagefestpunkte im Austauschformat NAS. Nur amtliche, gültige Werte und nur Punkte, die nicht als zerstört geführt werden. */
  function einzeln(xml) {
    function wert(t, n) { var m = new RegExp("<" + n + ">([^<]*)</" + n + ">").exec(t); return m ? klar(m[1]).trim() : ""; }
    var punkte = {}, l = [];
    (xml.match(/<AX_Lagefestpunkt\b[\s\S]*?<\/AX_Lagefestpunkt>/g) || []).forEach(function (t) {
      var id = /gml:id="([^"]+)"/.exec(t)[1], k = wert(t, "punktvermarkung");
      punkte[id] = { art: "lage", nr: wert(t, "punktkennung"), name: name(wert(t, "nameLagebeschreibung")), marke: marke(k), k: k };
    });
    (xml.match(/<AX_PunktortAU\b[\s\S]*?<\/AX_PunktortAU>/g) || []).forEach(function (t) {
      var zu = /<istTeilVon[^>]*urn:adv:oid:([^"]+)"/.exec(t), p = zu && punkte[zu[1]], s = /srsName="urn:adv:crs:([^"]+)"/.exec(t), o = wert(t, "gml:pos").split(/\s+/).map(Number), status = wert(t, "koordinatenstatus"), g = STUFE[wert(t, "genauigkeitsstufe")];
      if (!p || !s || status !== "1000" && status !== "2000" || o.some(isNaN)) return;
      if (s[1] === "ETRS89_UTM32" && o.length === 2) { p.e = o[0]; p.n = o[1]; p.genau = g || null; p.jahr = (/DateTime>(\d{4})/.exec(t) || ["", ""])[1]; }
      if (s[1] === "ETRS89_h") p.hell = o[0];
      if (s[1] === "DE_DHHN2016_NH") p.nhn = o[0];
    });
    Object.keys(punkte).forEach(function (id) { var p = punkte[id]; if (p.e && p.k !== "9500") l.push(p); }); // 9500: ohne Marke
    return l;
  }
  /* Kirchturmspitzen und Masten: Dort kann keine Station stehen. */
  function erreichbar(p) { return !/^28/.test(p.k || ""); }

  /* Festpunkte im Umkreis von r Metern um o. melde(text) zeigt den Fortschritt. Liefert Punkte nach Entfernung. */
  function suche(o, r, holen, melde) {
    var seite = "", mitte = [Math.round(o.e / 100) * 100, Math.round(o.n / 100) * 100], hoehe, w = r + 100, ergebnis = [];
    var rahmen = { TextboxLinksUntenOstwert: "32" + (mitte[0] - w), TextboxLinksUntenNordwert: String(mitte[1] - w), TextboxRechtsObenOstwert: "32" + (mitte[0] + w), TextboxRechtsObenNordwert: String(mitte[1] + w) };
    function weit(p) { return Math.hypot(p.e - o.e, p.n - o.n); }
    function nah(l) { return l.filter(function (p) { return weit(p) <= r; }).sort(function (a, b) { return weit(a) - weit(b); }).slice(0, ANZAHL); }
    function sende(ziel, neu) {
      var d = felder(seite); if (!("__VIEWSTATE" in d)) throw new Error("AFIS antwortet anders als erwartet");
      Object.keys(neu).forEach(function (k) { d[M + k] = neu[k]; }); d.__EVENTTARGET = ziel ? M + ziel : "";
      return holen("Anwendung", Object.keys(d).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(d[k]); }).join("&")).then(function (t) { seite = t; });
    }
    function waehle(k, x, ziel) { var n = {}; n[k] = x; return function () { return sende(ziel || k, n); }; }
    function ausgabe(form, neu) {
      return sende("", Object.assign({ DropDownListAusgabeForm: form, ButtonAusgabeStarten: "Ausgabe starten" }, neu)).then(function () {
        return /window\.open\s*\('AuskunftErgebnis'/.test(seite) ? holen("AuskunftErgebnis", null) : ""; // ohne Treffer gibt es kein Ergebnis
      });
    }
    melde("Fragt AFIS NRW nach Höhenfestpunkten …");
    return holen("Anwendung", null).catch(function () { return new Promise(function (f) { setTimeout(f, 2000); }).then(function () { return holen("Anwendung", null); }); }) // der Server weist gelegentlich ab
      .then(function (t) { seite = t; })
      .then(waehle("DropDownListPunktauswahl", "Punkte aus Koordinatenraster"))
      .then(function () { return ausgabe("HFP-Textliste", rahmen); })
      .then(function (t) { hoehe = nah(hoehen(t)); melde("Fragt AFIS NRW nach Lagefestpunkten …"); })
      .then(waehle("RadiobuttonAusgabeArt", "LFP", "RadiobuttonAusgabeArt$1"))
      .then(waehle("DropDownListPunktauswahl", "Punkte aus Koordinatenraster"))
      .then(function () { return ausgabe("KAFKA-Punktdaten", rahmen); })
      .then(function (t) {
        var l = nah(lagen(t)); if (!l.length) return "";
        melde("Holt Einzelheiten zu " + l.length + (l.length === 1 ? " Punkt …" : " Punkten …"));
        return waehle("DropDownListPunktauswahl", "Punkte aus einer Punktliste")().then(function () { return ausgabe("AFIS-NAS (LFP)", { TextboxPunktliste: l.map(function (p) { return p.nr; }).join("\r\n") }); });
      })
      .then(function (t) { ergebnis = hoehe.concat(einzeln(t).filter(erreichbar)); return ergebnis.sort(function (a, b) { return weit(a) - weit(b); }); });
  }

  var alles = { suche: suche, felder: felder, hoehen: hoehen, lagen: lagen, einzeln: einzeln, erreichbar: erreichbar };
  if (typeof module === "object" && module.exports) module.exports = alles; else welt.Amtlich = alles;
})(this);
