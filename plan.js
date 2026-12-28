/* Planung aus dem Baufeldplaner: Projektdatei lesen, Umrisse bilden, Punktfang.
   Formeln wie im Planer (beBand, beRechteck, bgVersatz, gmAr, gmFang). qa/planvergleich.js prüft beide gegeneinander.
   Plan: { format, name, null: [e, n], objekte: [{ eb, name, zu, p: [[x, y], …] }], hinweise } mit x, y in m ab null.
   Nur Lage, keine Höhen: Höhen aus Geländemodell oder Zeichnung würden das Abstecken verfälschen. Die Höhe misst die Station. */
(function (welt) {
  "use strict";
  var D = typeof module === "object" && module.exports ? require("./dxf.js") : welt.Dxf;
  var FORMAT = "nesseler-absteckplan";
  var EBENEN = [["be", "Einrichtung"], ["grenze", "Grundstück"], ["grube", "Baugrube"], ["bau", "Gebäude"], ["punkt", "Punkte"], ["plan", "Lageplan (DXF)"]];

  function zahl(v) { var x = parseFloat(String(v == null ? "" : v).replace(/[−–]/g, "-").replace(",", ".")); return isFinite(x) ? x : NaN; }
  function rechteck(e, n, l, w, grad) {
    var c = Math.cos(grad * Math.PI / 180), s = Math.sin(grad * Math.PI / 180);
    return [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]].map(function (p) { return [e + p[0] * c - p[1] * s, n + p[0] * s + p[1] * c]; });
  }
  function band(pts, b) {
    var li = [], re = [];
    function nrm(a, c) { var l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l]; }
    pts.forEach(function (p, i) {
      var n1 = nrm(pts[Math.max(0, i - 1)], pts[i === 0 ? 1 : i]), n2 = nrm(pts[i === pts.length - 1 ? i - 1 : i], pts[Math.min(pts.length - 1, i + 1)]);
      var m = [n1[0] + n2[0], n1[1] + n2[1]], ml = Math.hypot(m[0], m[1]) || 1, u = [m[0] / ml, m[1] / ml], d = b / 2 / Math.max(0.3, u[0] * n2[0] + u[1] * n2[1]);
      li.push([p[0] + u[0] * d, p[1] + u[1] * d]); re.push([p[0] - u[0] * d, p[1] - u[1] * d]);
    });
    return li.concat(re.reverse());
  }
  /* Seite i um d[i] nach außen, Ecken als Schnitt der versetzten Geraden */
  function versatz(r, d) {
    var m = r.length, K = r.map(function (a, i) { var b = r[(i + 1) % m], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return { a: a, u: [dx / l, dy / l], n: [dy / l, -dx / l] }; });
    return r.map(function (x, i) {
      var k = (i - 1 + m) % m, A = K[k], B = K[i], p = [A.a[0] + A.n[0] * d[k], A.a[1] + A.n[1] * d[k]], q = [B.a[0] + B.n[0] * d[i], B.a[1] + B.n[1] * d[i]], den = A.u[0] * B.u[1] - A.u[1] * B.u[0];
      if (Math.abs(den) < 1e-9) return q;
      var t = ((q[0] - p[0]) * B.u[1] - (q[1] - p[1]) * B.u[0]) / den;
      return [p[0] + t * A.u[0], p[1] + t * A.u[1]];
    });
  }
  function selbstschnitt(r) {
    for (var i = 0; i < r.length; i++) for (var j = i + 2; j < r.length; j++) if (!(i === 0 && j === r.length - 1) && D.segInter(r[i], r[(i + 1) % r.length], r[j], r[(j + 1) % r.length])) return true;
    return false;
  }

  /* Arbeitsraum einer Seite: Vorgabe, je Fläche oder je Seite; Bodenaustausch mit Lastausbreitung kann mehr verlangen */
  function arbeitsraum(g, f, i) {
    var a = zahl(f.ar), std = zahl(g.arStd), v = a >= 0 ? a : std >= 0 ? std : 0.5, s = f.arJe && f.seiten && f.seiten[i] ? zahl(f.seiten[i].ar) : NaN, t = 0, ue = 0;
    (g.unterbau || []).forEach(function (x) {
      var je = x.je && x.je[f.id], d = zahl(je != null && String(je).trim() !== "" ? je : x.d), w = zahl(x.w);
      if (!(d > 0)) return;
      t += d; if (x.flaeche === "last") ue = Math.max(ue, t / Math.tan((w >= 10 && w <= 90 ? w : 45) * Math.PI / 180));
    });
    return Math.max(s >= 0 ? s : v, ue);
  }

  /* Aus dem Katalog des Planers: Abstützung liegt vor der Drehachse; Grundfläche der Betonpumpe ist nicht gespeichert */
  var KRANMITTE = { ltm1100: 0.8925 }, OHNE_UMRISS = { pumpe: 1, haufen: 1, parkreihe: 1 };

  function einrichtung(liste, neu, hin) {
    liste.forEach(function (o) {
      var p = (o.points || []).filter(function (q) { return isFinite(q[0]) && isFinite(q[1]); }), name = String(o.name || o.type || "Objekt");
      if (o.stackOn) return; // steht auf einem anderen Container
      if (o.type === "fahrt") { if (p.length > 1) neu("be", name + " Fahrlinie", p, false); hin("Schleppkurven sind nur als Fahrlinie enthalten."); return; }
      if (OHNE_UMRISS[o.type] || !p.length && !(o.l > 0 && o.w > 0)) {
        if (isFinite(o.e) && isFinite(o.n)) neu("be", name + " Mitte", [[o.e, o.n]], false);
        hin(name + ": nur die Mitte ist enthalten, kein Umriss."); return;
      }
      if (!p.length) {
        var v = KRANMITTE[o.crane] || 0, w = (o.angle || 0) * Math.PI / 180;
        neu("be", name, rechteck(o.e + Math.cos(w) * v, o.n + Math.sin(w) * v, o.l, o.w, o.angle || 0), true);
        if (o.type === "kran") neu("be", name + " Drehachse", [[o.e, o.n]], false);
      } else if (o.l > 0) { // Zaun, Absperrgitter: Linie, in Lücken unterbrochen
        var luecken = o.gaps || [], teil = [p[0]];
        for (var i = 1; i < p.length; i++) {
          if (luecken.indexOf(i - 1) >= 0) { if (teil.length > 1) neu("be", name, teil, false); teil = [p[i]]; } else teil.push(p[i]);
        }
        if (teil.length > 1) neu("be", name, teil, false);
      } else if (o.w > 0) { if (p.length > 1) neu("be", name, band(p, o.w), true); } else if (p.length > 2) neu("be", name, p, true);
    });
  }

  /* Der Planer liest Bögen, aber keine Kreise, und das Zentrum geht beim Zerlegen in Strecken verloren. Deshalb vorab: Kreis als voller
     Bogen, und jeder Bogen auf eine eigene Ebene „Name\u0001Nummer“. So bleibt dxf.js unverändert und die Strecken bleiben zuordenbar. */
  function boegen(text) {
    var L = String(text).split(/\r\n|\r|\n/), aus = [], nr = 0, in_ = false, kreis = false, eb = false;
    function ende() { if (in_) { if (!eb) aus.push("8", "0\u0001" + nr); if (kreis) aus.push("50", "0", "51", "360"); } in_ = false; }
    for (var i = 0; i + 1 < L.length; i += 2) {
      var c = L[i].trim(), w = L[i + 1], k = w.trim();
      if (c === "0") { ende(); if (k === "CIRCLE" || k === "ARC") { in_ = true; kreis = k === "CIRCLE"; eb = false; nr++; w = "ARC"; } }
      else if (in_ && c === "8") { eb = true; w = k + "\u0001" + nr; }
      aus.push(L[i], w);
    }
    ende(); return aus.join("\n");
  }
  /* Zentrum einer Streckenfolge auf einem Kreis; null, wenn es keiner ist (verzerrter Block) */
  function zentrum(l) {
    var p = l.map(function (s) { return [s[0], s[1]]; }), z = l[l.length - 1]; p.push([z[2], z[3]]);
    var o = p[0], b = p[Math.round(l.length / 3)], c = p[Math.round(l.length * 2 / 3)], bx = b[0] - o[0], by = b[1] - o[1], cx = c[0] - o[0], cy = c[1] - o[1], d = 2 * (bx * cy - by * cx);
    if (Math.abs(d) < 1e-9) return null;
    var B = bx * bx + by * by, C = cx * cx + cy * cy, m = [o[0] + (cy * B - by * C) / d, o[1] + (bx * C - cx * B) / d], r = Math.hypot(o[0] - m[0], o[1] - m[1]);
    return p.every(function (q) { return Math.abs(Math.hypot(q[0] - m[0], q[1] - m[1]) - r) < 0.001; }) ? m : null;
  }
  function dxf(d, neu, hin) {
    var r, name = d.name || "Lageplan"; try { r = D.dxfPlan(boegen(d.text)); } catch (x) { return hin(name + " lässt sich nicht lesen."); }
    var aus = d.aus || [], alle = [];
    r.layers.forEach(function (l) {
      var n = l.split("\u0001"), S = r.segs[l], von = 0; if (aus.indexOf(n[0]) >= 0) return;
      if (n.length < 2) return S.forEach(function (s) { alle.push([l, s]); });
      for (var i = 1; i <= S.length; i++) { // ein Bogen im Block kann mehrfach eingesetzt sein: je zusammenhängende Folge ein Bogen
        if (i < S.length && S[i][0] === S[i - 1][2] && S[i][1] === S[i - 1][3] && !zu(S, von, i - 1)) continue;
        var teil = S.slice(von, i), m = zentrum(teil), ganz = zu(S, von, i - 1);
        teil.forEach(function (s, k) { alle.push([n[0], s, m && { m: m, a: !ganz && k === 0, b: !ganz && k === teil.length - 1 }]); }); von = i;
      }
    });
    function zu(S, a, b) { return b - a > 2 && Math.hypot(S[a][0] - S[b][2], S[a][1] - S[b][3]) < 1e-6; }
    if (!alle.length) return hin(name + ": keine Linien gefunden.");
    function median(k) { return alle.map(function (a) { return a[1][k]; }).sort(function (a, b) { return a - b; })[alle.length >> 1]; }
    var e = median(0), n = median(1), ab = e >= 32e6 && e < 33e6 ? 32e6 : 0; e -= ab;
    if (!(e > 2.5e5 && e < 9.5e5 && n > 5.2e6 && n < 6.15e6)) return hin(name + " liegt nicht in UTM Zone 32 und fehlt deshalb.");
    alle.forEach(function (a) { var s = a[1]; if (Math.hypot(s[0] - s[2], s[1] - s[3]) > 0.001) neu("plan", a[0], [[s[0] - ab, s[1]], [s[2] - ab, s[3]]], false, a[2] && { m: [a[2].m[0] - ab, a[2].m[1]], a: a[2].a, b: a[2].b }); });
  }

  /* Projektdatei des Planers (.gelaende.json) oder fertiger Absteckplan. Wirft einen Fehler mit Text für den Nutzer. */
  function ausDatei(text) {
    var d; try { d = JSON.parse(String(text).replace(/^\uFEFF/, "")); } catch (x) { throw new Error("Die Datei ist kein lesbares Projekt."); }
    if (d && d.format === FORMAT) { if (d.version !== 1 || !Array.isArray(d.objekte) || !Array.isArray(d.null)) throw new Error("Dieser Absteckplan passt nicht zur App."); return pruefen(d); }
    if (!d || d.format !== "nesseler-gelaendedaten") throw new Error("Das ist keine Projektdatei des Baufeldplaners.");
    if (d.bereich && d.bereich.ks && d.bereich.ks !== "EPSG:25832") throw new Error("Das Projekt liegt nicht in UTM Zone 32.");
    var b = d.bereich, m = d.module || {}, null_ = b ? [Math.round((b.e0 + b.e1) / 2), Math.round((b.n0 + b.n1) / 2)] : null, objekte = [], hinweise = [];
    function hin(t) { if (hinweise.indexOf(t) < 0) hinweise.push(t); }
    function neu(eb, name, p, zu, kreis) { // kreis: Strecke eines Bogens mit Zentrum m; a, b: Anfang oder Ende ist ein echtes Bogenende
      if (!null_) null_ = [Math.round(p[0][0]), Math.round(p[0][1])];
      var o = { eb: eb, name: name, zu: !!zu, p: p.map(function (q) { return [Math.round((q[0] - null_[0]) * 1e4) / 1e4, Math.round((q[1] - null_[1]) * 1e4) / 1e4]; }) };
      if (kreis) o.kreis = { m: [Math.round((kreis.m[0] - null_[0]) * 1e4) / 1e4, Math.round((kreis.m[1] - null_[1]) * 1e4) / 1e4], a: !!kreis.a, b: !!kreis.b };
      objekte.push(o);
    }
    einrichtung((m.Baustelleneinrichtung || {}).objects || [], neu, hin);
    (d.auswahl || []).forEach(function (f) {
      var q = f.props || {}, nr = q.flstnrzae ? "Flurstück " + q.flstnrzae + (q.flstnrnen ? "/" + q.flstnrnen : "") : "Grundstück";
      (f.polys || []).forEach(function (pl) { pl.forEach(function (r) { var a = r[0], z = r[r.length - 1]; neu("grenze", nr, a[0] === z[0] && a[1] === z[1] ? r.slice(0, -1) : r, true); }); });
    });
    if ((d.auswahl || []).length) hin("Grenzen stammen aus dem Kataster. Sie ersetzen keine amtliche Grenzanzeige."); else hin("Im Projekt ist kein Grundstück ausgewählt, deshalb fehlen Grenzen.");
    var g = m.Grubenmodell || {};
    (g.fl || []).forEach(function (f) {
      if (!f.ring || f.ring.length < 3) return;
      neu("grube", f.name + " Bauwerk", f.ring, true);
      var s = versatz(f.ring, f.ring.map(function (x, i) { return arbeitsraum(g, f, i); }));
      if (selbstschnitt(s)) hin(f.name + ": Arbeitsraum zu groß, Sohle fehlt."); else neu("grube", f.name + " Sohle", s, true);
    });
    if ((g.fl || []).length) hin("Die Böschungsoberkante fehlt. Sie hängt vom Gelände ab und steht nicht in der Projektdatei.");
    else if (d.baugrube) hin("Die Baugrube stammt aus einer älteren Fassung. Projekt im Planer öffnen und neu speichern.");
    if (d.ifc) hin("Der Gebäudeumriss steht nicht in der Projektdatei.");
    (d.punkte || []).forEach(function (p) { if (isFinite(p.E) && isFinite(p.N)) neu("punkt", String(p.label || "Punkt"), [[p.E, p.N]], false); });
    [d.lageplan, g.plan].forEach(function (x) { if (x && x.text) dxf(x, neu, hin); });
    if (!objekte.length) throw new Error("Im Projekt ist noch nichts zum Abstecken geplant.");
    return pruefen({ format: FORMAT, version: 1, name: String(d.name || d.ortName || "Projekt"), stand: d.gespeichert || "", ks: "EPSG:25832", null: null_, objekte: objekte, hinweise: hinweise });
  }
  /* Nur Zahlen und Texte durchlassen, die zur Anzeige passen */
  function pruefen(d) {
    var ok = function (q) { return Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]) && typeof q[0] === "number" && typeof q[1] === "number"; };
    if (!ok(d.null) || !d.objekte.every(function (o) { return o && Array.isArray(o.p) && o.p.length && o.p.every(ok); })) throw new Error("Die Datei enthält unlesbare Koordinaten.");
    d.objekte = d.objekte.map(function (o) { // Höhen aus fremden Dateien fallen hier weg
      var x = { eb: EBENEN.some(function (x) { return x[0] === o.eb; }) ? o.eb : "plan", name: String(o.name), zu: !!o.zu, p: o.p.map(function (q) { return [q[0], q[1]]; }) };
      if (o.kreis && ok(o.kreis.m)) x.kreis = { m: [o.kreis.m[0], o.kreis.m[1]], a: !!o.kreis.a, b: !!o.kreis.b };
      return x;
    });
    d.name = String(d.name || "Projekt"); d.hinweise = (d.hinweise || []).map(String);
    return d;
  }

  /* ---------- Punktfang wie beim Zeichnen der Baugrube im Planer ---------- */
  var FANG = [["end", "Endpunkt", "□"], ["mitte", "Mitte", "△"], ["schnitt", "Schnittpunkt", "✕"], ["zentrum", "Zentrum", "○"], ["lot", "Lot", "⊥"], ["naechst", "Nächster", "◇"]];
  var Z = 4; // Raster in m
  function Index(plan) {
    var ix = this; this.segs = []; this.raster = new Map(); this.punkte = []; this.mitten = []; var da_ = {};
    plan.objekte.forEach(function (o) {
      if (o.p.length === 1) { ix.punkte.push({ p: o.p[0], o: o }); return; }
      var m = o.kreis ? o.kreis.m : o.eb === "be" && rechtwinklig(o) ? [(o.p[0][0] + o.p[2][0]) / 2, (o.p[0][1] + o.p[2][1]) / 2] : null, ms = m && m + o.eb;
      if (m && !(o.kreis && da_[ms])) { da_[ms] = 1; ix.mitten.push({ p: m, o: o }); }
      for (var i = 0; i < o.p.length - (o.zu ? 0 : 1); i++) {
        var a = o.p[i], b = o.p[(i + 1) % o.p.length], k = ix.segs.push({ a: a, b: b, o: o, i: i }) - 1;
        // Zellen entlang der Linie; auch lange Linien bleiben so überall greifbar
        var n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (Z / 2))), da = {};
        for (var j = 0; j <= n; j++) {
          var x = Math.floor((a[0] + (b[0] - a[0]) * j / n) / Z), y = Math.floor((a[1] + (b[1] - a[1]) * j / n) / Z);
          for (var u = x - 1; u <= x + 1; u++) for (var v = y - 1; v <= y + 1; v++) {
            var s = u + "," + v; if (da[s]) continue; da[s] = 1;
            var l = ix.raster.get(s); if (!l) ix.raster.set(s, l = []); l.push(k);
          }
        }
      }
    });
  }
  function rechtwinklig(o) { var p = o.p; return o.zu && p.length === 4 && Math.hypot(p[0][0] + p[2][0] - p[1][0] - p[3][0], p[0][1] + p[2][1] - p[1][1] - p[3][1]) < 0.002; }
  Index.prototype.nahe = function (x, y, r, an) {
    var da = new Set();
    for (var u = Math.floor((x - r) / Z); u <= Math.floor((x + r) / Z); u++) for (var v = Math.floor((y - r) / Z); v <= Math.floor((y + r) / Z); v++) (this.raster.get(u + "," + v) || []).forEach(function (k) { da.add(k); });
    var s = this.segs; return Array.from(da).map(function (k) { return s[k]; }).filter(function (q) { return an(q.o); });
  };
  function fuss(p, a, b, frei) {
    var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 < 1e-9 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
    return { roh: t, t: frei ? t : t = Math.max(0, Math.min(1, t)), p: [a[0] + t * dx, a[1] + t * dy] };
  }
  /* u: angetippte Stelle, tol: Fangweite in m, F: eingeschaltete Arten, von: eigener Standort für das Lot, an(o): Ebene sichtbar */
  Index.prototype.fang = function (u, tol, F, von, an) {
    var kand = [], segs = this.nahe(u[0], u[1], tol + 0.5, an);
    function add(p, art, prio, s, o, i) { var d = Math.hypot(p[0] - u[0], p[1] - u[1]); if (d <= tol) kand.push({ p: p, art: art, prio: prio, d: d, seg: s, o: o, ecke: i }); }
    /* Zentrum: die Mitte selbst oder die Kreislinie antippen. Bei Rechtecken nur näher an der Mitte als am Rand, sonst wäre bei
       kleinem Maßstab keine Kante mehr zu treffen. Die Teilstriche eines Kreises sind dann keine Endpunkte. */
    var Kr = F.zentrum ? function (s) { return s.o.kreis; } : function () { return null; };
    if (F.zentrum) {
      this.mitten.forEach(function (q) {
        if (!an(q.o)) return; var d = Math.hypot(q.p[0] - u[0], q.p[1] - u[1]); if (d > tol) return;
        if (q.o.kreis || q.o.p.every(function (a, i) { var f = fuss(u, a, q.o.p[(i + 1) % 4]).p; return Math.hypot(f[0] - u[0], f[1] - u[1]) > d; })) add(q.p, "zentrum", 1.5, null, q.o);
      });
      segs.forEach(function (s) { if (!s.o.kreis) return; var f = fuss(u, s.a, s.b).p, d = Math.hypot(f[0] - u[0], f[1] - u[1]); if (d <= tol) kand.push({ p: s.o.kreis.m, art: "zentrum", prio: 3, d: d, seg: null, o: s.o }); });
    }
    if (F.end) {
      segs.forEach(function (s) { var k = Kr(s); if (!k || k.a) add(s.a, "end", 0, s, s.o, s.i); if (!k || k.b) add(s.b, "end", 0, s, s.o, (s.i + 1) % s.o.p.length); });
      this.punkte.forEach(function (q) { if (an(q.o)) add(q.p, "end", 0, null, q.o, 0); });
    }
    if (F.schnitt && segs.length < 400) for (var i = 0; i < segs.length; i++) for (var j = i + 1; j < segs.length; j++) { var p = D.segInter(segs[i].a, segs[i].b, segs[j].a, segs[j].b); if (p) add(p, "schnitt", 1, segs[i], segs[i].o); }
    if (F.mitte) segs.forEach(function (s) { if (!Kr(s)) add([(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2], "mitte", 2, s, s.o); });
    if (F.lot && von) segs.forEach(function (s) { var q = fuss(von, s.a, s.b, true); if (q.roh >= 0 && q.roh <= 1) add(q.p, "lot", 3, s, s.o); });
    if (F.naechst) segs.forEach(function (s) { add(fuss(u, s.a, s.b).p, "naechst", 4, s, s.o); });
    // wie im Planer: Endpunkt, Schnittpunkt und Mitte (der nächste davon) vor Lot vor Nächster
    var stufen = [function (x) { return x.prio <= 2; }, function (x) { return x.prio === 3; }, function (x) { return x.prio === 4; }];
    for (var k = 0; k < 3; k++) { var a = kand.filter(stufen[k]); if (a.length) return a.reduce(function (m, x) { return x.d < m.d - 1e-9 || Math.abs(x.d - m.d) <= 1e-9 && x.prio < m.prio ? x : m; }); }
    return null;
  };
  function artText(a) { return (FANG.find(function (x) { return x[0] === a; }) || ["", ""])[1]; }

  var alles = { ausDatei: ausDatei, Index: Index, fuss: fuss, artText: artText, FANG: FANG, EBENEN: EBENEN, FORMAT: FORMAT, versatz: versatz };
  if (typeof module === "object" && module.exports) module.exports = alles; else welt.Plan = alles;
})(this);
