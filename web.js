/* Nur für die Webseite: ahmt Station und SAPOS nach. In die App kommt diese Datei nicht, damit dort nie Beispieldaten erscheinen. */
(function () {
  "use strict";
  var ORT = { e: 359700, n: 5651900 }, SPEICHER = "rtk-beispiel"; // erfundene Lage
  var ist = { e: ORT.e, n: ORT.n }, lauf = 1, t = 0, start = 0, angemeldet = false, steht = false, bn = { b: 51, l: 7 };
  function rausch(s) { return (Math.random() + Math.random() + Math.random() - 1.5) * s; }
  function geo(e, n) { // Umkehrung von Rechnen.utm durch Nachbessern
    for (var i = 0; i < 6; i++) { var u = window.Rechnen.utm(bn.b, bn.l); bn.b += (n - u.n) / 111250; bn.l += (e - u.e) / (111320 * Math.cos(bn.b * Math.PI / 180)); }
    return bn;
  }
  function lesen() { try { return localStorage.getItem(SPEICHER) || ""; } catch (x) { return ""; } }
  /* Erfundene Planung im Dateiformat des Baufeldplaners */
  function r(x, y) { return [ORT.e + x, ORT.n + y]; }
  function o(type, name, x, y, winkel, l, w) { return { type: type, name: name, e: ORT.e + x, n: ORT.n + y, angle: winkel, l: l, w: w }; }
  function w(type, name, p, l, b) { return { type: type, name: name, points: p.map(function (q) { return r(q[0], q[1]); }), l: l, w: b, gaps: [] }; }
  var zaun = []; for (var i = 0; i <= 14; i++) zaun.push([-26 + i * 3.5, -23]); for (i = 1; i <= 12; i++) zaun.push([23, -23 + i * 3.5]);
  var grund = [r(-28, -25), r(25, -25), r(27, 24), r(-26, 27), r(-28, -25)];
  function beispiel() {
    var kreis = [[9.5, -18.5, 1.2]].map(function (k) { return ["0", "CIRCLE", "8", "Schacht", "10", ORT.e + k[0], "20", ORT.n + k[1], "40", k[2]].join("\n"); }).join("\n");
    return JSON.stringify({ format: "nesseler-gelaendedaten", name: "Beispielbaustelle", lageplan: { name: "Lageplan", text: "0\nSECTION\n2\nENTITIES\n" + kreis + "\n0\nENDSEC\n0\nEOF\n" }, bereich: { e0: ORT.e - 40, e1: ORT.e + 40, n0: ORT.n - 40, n1: ORT.n + 40, ks: "EPSG:25832" },
      auswahl: [{ props: { flstnrzae: "12", flstnrnen: "3" }, polys: [[grund]] }],
      module: { Baustelleneinrichtung: { objects: [o("buero6", "Bürocontainer 20′", -20, 20, 0, 6.058, 2.438), o("buero6", "Bürocontainer 20′", -13.9, 20, 0, 6.058, 2.438), o("san6", "Sanitärcontainer 20′", -7.8, 20, 0, 6.058, 2.438), o("kran", "Turmdrehkran", 15.5, 6, 20, 4.6, 4.6), o("mulde7_0", "Absetzmulde", 18.5, -16, 90, 3.6, 1.8), w("strasse", "Baustraße", [[-24, 14], [4, 14], [19, 17]], 0, 4), w("zaun", "Bauzaun", zaun, 3.5, 0.25), w("lager", "Lagerfläche", [[8, -4], [19, -4], [19, -12], [8, -12]], 0, 0)] },
        Grubenmodell: { arStd: "0.50", unterbau: [], fl: [{ id: "f1", name: "Fläche 1", ring: [r(-20, -18), r(3, -18), r(3, 6), r(-9, 6), r(-9, -2), r(-20, -2)], ar: "", seiten: [] }] } } });
  }
  var muster = JSON.stringify({ soll: [], reg: [], nr: "1", bez: "" }), PLAN = SPEICHER + "-plan";
  /* Luftbild und Flurstücke sind echt und kommen direkt von Geobasis NRW, dieselben Adressen wie in Geobasis.java */
  window.GeoAdresse = function (n) {
    var z = n.match(/\d+/g).map(Number), luft = n[0] === "l", k = luft ? z.shift() : 256, b = [z[0] * k, z[1] * k, z[0] * k + k, z[1] * k + k].join(","), ks = "http://www.opengis.net/def/crs/EPSG/0/25832";
    return luft ? "https://www.wms.nrw.de/geobasis/wms_nw_dop?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=nw_dop_rgb&STYLES=&CRS=EPSG:25832&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg&BBOX=" + b : "https://ogc-api.nrw.de/lika/v1/collections/flurstueck/items?f=json&limit=1000&crs=" + ks + "&bbox-crs=" + ks + "&bbox=" + b;
  };
  window.Handy = {
    version: function () { return "Webseite"; }, gerufen: function () { return false; }, zumPlaner: function () { return true; }, hierBleiben: function () { }, grenzen: function () { },
    planLaden: function () { try { var p = localStorage.getItem(PLAN); return p === null ? beispiel() : p; } catch (x) { return beispiel(); } },
    planAblegen: function (x) { try { localStorage.setItem(PLAN, x); return true; } catch (f) { return false; } },
    stand: function () {
      t += 0.5; var s = t - start, art = !angemeldet || s < 2 ? "keine" : s < 5 ? "float" : "fix", z = art === "fix" && !steht && window.rtkZiel && window.rtkZiel();
      if (z) { var de = z.e - ist.e, dn = z.n - ist.n, w = Math.hypot(de, dn), k = w < 0.012 ? 0 : Math.min(1.8, w * 0.3) / w; ist.e += de * k; ist.n += dn * k; } // geht von selbst auf den gewählten Punkt zu
      var proben = art === "fix" && !steht ? Math.floor((s - 5) / 15) : 0;
      var g = geo(ist.e + rausch(art === "fix" ? 0.006 : 0.4), ist.n + rausch(art === "fix" ? 0.006 : 0.4));
      return JSON.stringify({ stand: art, lauf: lauf, breite: g.b, laenge: g.l, hoehe: 112.3 + rausch(0.01), satelliten: 17, alter: 1, ratio: 9, epoche: Math.floor(steht ? t * 6 : t * 2), rechnet: angemeldet, sapos: 3, saposText: "", korrekturen: s > 1 ? Math.floor(t * 2) : 0, basis: 19, basisWeg: 0.01, snr: 44, messungen: Math.floor(t * 2), fehlerhaft: 0, bahnen: 60, folge: lauf, proben: proben, probeAlter: proben ? (s - 5) % 15 : -1, probeLage: 0.007, probeHoehe: 0.011, gps: 8, glonass: 5, galileo: 6, beidou: 7, station: s < 1 ? "fehlt" : "gut", stationText: "Beispieldaten", netz: "WLAN" });
    },
    neuRechnen: function (bewegt) { steht = !bewegt; start = t - 1; return ++lauf; },
    stationErlauben: function () { },
    zugang: function () { return angemeldet ? JSON.stringify({ rechner: "sapos-nw-ntrip.de", port: 2101, dienst: "VRS_3_4G_NW", benutzer: "beispiel" }) : ""; },
    zugangSpeichern: function () { angemeldet = true; start = t; return ""; },
    zugangLoeschen: function () { angemeldet = false; }, beidou: function () { },
    laden: function () { return lesen() || muster; },
    ablegen: function (x) { try { localStorage.setItem(SPEICHER, x); return true; } catch (f) { return false; } },
    dateiHolen: function () {
      var i = document.createElement("input"); i.type = "file"; i.accept = ".json,.txt,.csv,.asc,.pkt,text/plain";
      i.onchange = function () { if (i.files[0]) i.files[0].text().then(window.dateiDa, function () { window.dateiFehler("Datei lässt sich nicht lesen."); }); };
      i.click();
    },
    afisFelder: function () { }, nachweis: function () { return "In der App öffnet sich hier der amtliche Nachweis mit Lageskizze."; },
    weitergeben: function (name, text) {
      name = "Beispiel_" + name;
      var d = new File([text], name, { type: "text/plain" });
      if (navigator.canShare && navigator.canShare({ files: [d] })) { navigator.share({ files: [d], title: name }).catch(function (x) { if (x.name !== "AbortError") laden(name, text); }); return ""; }
      laden(name, text); return "";
    }
  };
  /* Erfundene Festpunkte rund um die erfundene Baustelle. In der App kommen sie von AFIS NRW, das Abfragen aus fremden Webseiten nicht zulässt. */
  window.AmtlichBeispiel = function (o, r, holen, melde) {
    var l = [["lage", "Beispielkirche", "Meißelzeichen", 61.214, 48.377, 66.108, "2003"], ["lage", "Beispielkirche", "Rohr", 96.52, 71.903, 66.391, "2003"], ["hoehe", "Musterstr. 12, Schule", "Mauerbolzen, waagerecht", -74, 39, 66.842, "2022"], ["hoehe", "Musterplatz 3", "Mauerbolzen, waagerecht", 118, -92, 67.215, "2022"], ["lage", "Beispielfeld", "Stein, darunter Platte", -212.336, -148.71, 64.93, "2004"], ["hoehe", "Beispielweg, Brücke", "Höhenmarke", 264, 187, 65.077, "1989"]];
    melde("Beispiel, fragt nicht wirklich ab …");
    return new Promise(function (f) { setTimeout(function () { f(l.map(function (p, i) { var x = { art: p[0], nr: "999900000" + i, name: p[1], marke: p[2], e: ORT.e + p[3], n: ORT.n + p[4], jahr: p[6] }; if (p[0] === "lage") { x.genau = 0.005; x.hell = p[5] + 46.2; } else x.nhn = p[5]; return x; }).filter(function (p) { return Math.hypot(p.e - o.e, p.n - o.n) <= r; }).sort(function (a, b) { return Math.hypot(a.e - o.e, a.n - o.n) - Math.hypot(b.e - o.e, b.n - o.n); })); }, 900); });
  };
  function laden(name, text) { // Browser ohne Teilen-Menü
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = name; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  document.addEventListener("DOMContentLoaded", function () {
    document.getElementById("beispiel").hidden = false;
    document.getElementById("anmHinweis").textContent = "So sieht die Anmeldung in der App aus. Hier im Web sind es Beispieldaten, deinen echten Zugang bitte nur in der App eingeben.";
  });
  ["zUser", "zPass", "zHost", "zPort", "zDienst"].forEach(function (i) { document.getElementById(i).readOnly = true; });
  document.getElementById("zUser").value = "beispiel"; document.getElementById("zPass").placeholder = "nur in der App";
})();
