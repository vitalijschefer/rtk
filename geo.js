/* Luftbild und Flurstücke von Geobasis NRW unter der Planung. In der App holt sie Geobasis.java, auf der Webseite der Browser (window.GeoAdresse).
   Kacheln zählen in ganzen Kantenlängen ab Rechtswert und Hochwert 0 (UTM 32). */
(function (welt) {
  "use strict";
  var STUFEN = [64, 256, 1024, 4096], BILD = 512, FLUR = 256, ZUGLEICH = 4, BEHALTEN = 70, AB = 0.9 /* Flurstücke ab so vielen Bildpunkten je m */, GELB = "#ffe25a", BRAUN = "#7a6200";

  function flaeche2(r) { return r.reduce(function (a, p, i) { var q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0); }
  /* Stelle für die Nummer: in Höhe des Schwerpunkts die Mitte des längsten Stücks, das im Flurstück liegt */
  function platz(ringe) {
    var r = ringe[0], a = flaeche2(r) || 1e-9, y = r.reduce(function (s, p, i) { var q = r[(i + 1) % r.length]; return s + (p[1] + q[1]) * (p[0] * q[1] - q[0] * p[1]); }, 0) / (3 * a), x = [], best = null;
    ringe.forEach(function (r) { r.forEach(function (p, i) { var q = r[(i + 1) % r.length]; if (p[1] > y !== q[1] > y) x.push(p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }); });
    x.sort(function (a, b) { return a - b; });
    for (var i = 0; i + 1 < x.length; i += 2) if (!best || x[i + 1] - x[i] > best.breit) best = { x: (x[i] + x[i + 1]) / 2, y: y, breit: x[i + 1] - x[i] };
    return best;
  }
  function nummer(p) { return p.flstnrzae ? p.flstnrzae + (p.flstnrnen ? "/" + p.flstnrnen : "") : "ohne Nummer"; }
  /* GeoJSON eines Flurstücksfelds: Umringe bezogen auf die Ecke der Kachel, damit die Zahlen klein bleiben */
  function flurLesen(d, e0, n0) {
    var ringe = [], namen = [], objekte = [];
    (d.features || []).forEach(function (f) {
      var g = f.geometry, p = f.properties || {}, l = !g ? [] : g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [], groesste = null;
      l.forEach(function (poly) {
        var r = poly.map(function (r) { return r.map(function (k) { return [k[0] - e0, k[1] - n0]; }); }).filter(function (r) { return r.length > 2; }); if (!r.length) return;
        r.forEach(function (k) { var z = k[k.length - 1]; if (z[0] === k[0][0] && z[1] === k[0][1]) k = k.slice(0, -1); objekte.push({ p: k, zu: true, eb: "flur", name: nummer(p) }); }); // zum Antippen
        ringe.push.apply(ringe, r); if (!groesste || Math.abs(flaeche2(r[0])) > Math.abs(flaeche2(groesste[0]))) groesste = r;
      });
      var o = groesste && p.flstnrzae ? platz(groesste) : null; if (o) namen.push({ id: String(p.flurstid || f.id), text: nummer(p), x: o.x, y: o.y, breit: o.breit });
    });
    return { ringe: ringe, namen: namen, objekte: objekte };
  }
  function stufe(s) { return STUFEN.reduce(function (m, k) { return k / BILD <= 0.85 / s ? k : m; }, STUFEN[0]); } // s: Bildpunkte je m
  /* Kacheln im Bild, die nächsten zur Mitte zuerst. k: Kantenlänge, m: Mitte, r: Umkreis des Bildes in m */
  function imBild(k, m, r) {
    var l = [], h = k * Math.SQRT1_2;
    for (var x = Math.max(0, Math.floor((m[0] - r) / k)); x * k < m[0] + r; x++) for (var y = Math.max(0, Math.floor((m[1] - r) / k)); y * k < m[1] + r; y++) { var d = Math.hypot((x + 0.5) * k - m[0], (y + 0.5) * k - m[1]); if (d < r + h) l.push({ x: x, y: y, d: d }); }
    return l.sort(function (a, b) { return a.d - b.d; });
  }

  /* neu: wird gerufen, wenn eine Kachel da ist */
  function Geo(neu) { this.da = new Map(); this.offen = new Set(); this.pech = new Map(); this.liste = []; this.neu = neu; this.fehler = false; }
  Geo.prototype._holen = function () {
    var t = this;
    while (t.offen.size < ZUGLEICH) {
      var n = t.liste.find(function (n) { return !t.da.has(n) && !t.offen.has(n) && !(t.pech.get(n) > Date.now()); }); if (!n) return;
      t._eine(n);
    }
  };
  Geo.prototype._eine = function (n) {
    var t = this, bild = n[0] === "l"; t.offen.add(n);
    fetch(welt.GeoAdresse ? welt.GeoAdresse(n) : n).then(function (a) { if (!a.ok) throw 0; return bild ? a.blob().then(function (b) { return createImageBitmap(b); }) : a.json(); }).then(function (d) {
      if (!bild) { var p = n.match(/\d+/g), pf = new Path2D(); d = flurLesen(d, p[0] * FLUR, p[1] * FLUR); d.ringe.forEach(function (r) { r.forEach(function (k, i) { if (i) pf.lineTo(k[0], k[1]); else pf.moveTo(k[0], k[1]); }); pf.closePath(); }); d = { pfad: pf, namen: d.namen, objekte: d.objekte, e: p[0] * FLUR, n: p[1] * FLUR }; }
      t.da.set(n, d); t.pech.delete(n); t.fehler = false;
    }).catch(function () { t.pech.set(n, Date.now() + 15000); t.fehler = true; }).then(function () { t.offen.delete(n); t._holen(); t.neu(); });
  };
  Geo.prototype._nimm = function (n) { var d = this.da.get(n); if (d) { this.da.delete(n); this.da.set(n, d); } return d; }; // zuletzt gebraucht steht hinten
  /* o: Nullpunkt der Karte [Rechtswert, Hochwert], an: { luft, flur }. Liefert, ob ein Luftbild zu sehen ist: Danach richten sich die Farben darüber. */
  Geo.prototype.male = function (f, v, o, an) {
    var g = f.g, t = this, q = f.q * v.s, c = Math.cos(v.w || 0), s = Math.sin(v.w || 0), dx = f.B / 2 - v.cx, dy = v.cy - f.H / 2; // Bildmitte in m, die Ansicht kann daneben liegen
    var m = [o[0] + v.x + (dx * c + dy * s) / v.s, o[1] + v.y + (-dx * s + dy * c) / v.s], r = Math.hypot(f.B, f.H) / 2 / v.s, will = [], zusehen = false;
    function lage(e, n) { var x = e - o[0] - v.x, y = n - o[1] - v.y; g.setTransform(q * c, -q * s, -q * s, -q * c, f.q * v.cx + q * (x * c - y * s), f.q * v.cy - q * (y * c + x * s)); }
    g.save();
    if (an.luft) {
      var ziel = stufe(v.s), naht = 0.6 / v.s;
      STUFEN.slice().reverse().filter(function (k) { return k >= ziel; }).forEach(function (k) { // gröbere Kacheln bleiben stehen, bis die feinen da sind
        imBild(k, m, r).forEach(function (p) {
          var n = "luftbild/" + k + "/" + p.x + "/" + p.y + ".jpg", b = t._nimm(n); if (k === ziel) will.push(n); if (!b) return; zusehen = true;
          lage(p.x * k, (p.y + 1) * k); g.scale(1, -1); g.drawImage(b, 0, 0, k + naht, k + naht);
        });
      });
    }
    if (an.flur && v.s >= AB) {
      var felder = imBild(FLUR, m, r).map(function (p) { var n = "flur/" + p.x + "/" + p.y + ".json"; will.push(n); return t._nimm(n); }).filter(Boolean);
      g.lineJoin = "round";
      (zusehen ? [["rgba(20,30,40,.55)", 3], [GELB, 1.4]] : [[BRAUN, 1.2]]).forEach(function (z) { g.strokeStyle = z[0]; g.lineWidth = z[1] / v.s; felder.forEach(function (d) { lage(d.e, d.n); g.stroke(d.pfad); }); });
      g.setTransform(f.q, 0, 0, f.q, 0, 0); g.font = "600 12px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 3;
      var schon = {};
      felder.forEach(function (d) { d.namen.forEach(function (k) {
        if (schon[k.id]) return; schon[k.id] = 1; if (k.breit * v.s < g.measureText(k.text).width + 6) return;
        var x = d.e + k.x - o[0] - v.x, y = d.n + k.y - o[1] - v.y, X = v.cx + v.s * (x * c - y * s), Y = v.cy - v.s * (y * c + x * s); if (X < 0 || Y < 0 || X > f.B || Y > f.H) return;
        if (zusehen) { g.strokeStyle = "rgba(20,30,40,.8)"; g.strokeText(k.text, X, Y); } g.fillStyle = zusehen ? GELB : BRAUN; g.fillText(k.text, X, Y);
      }); });
    }
    g.restore();
    t.liste = will; var halten = new Set(will);
    t.da.forEach(function (b, n) { if (t.da.size > BEHALTEN && !halten.has(n)) { t.da.delete(n); if (b.close) b.close(); } });
    t._holen(); return zusehen;
  };
  /* Ecke oder Grenzlinie an der angetippten Stelle (Rechtswert e, Hochwert n), tol: Fangweite in m, arten: Punktfang wie bei der Planung.
     Der Name nennt alle Flurstücke, die an dieser Ecke oder Linie liegen. */
  Geo.prototype.fang = function (e, n, tol, arten, Index) {
    var best = null, nr = [], da = [], alle = function () { return true; };
    this.da.forEach(function (d, name) {
      if (name[0] !== "f" || e < d.e - tol || n < d.n - tol || e > d.e + FLUR + tol || n > d.n + FLUR + tol) return;
      if (!d.index) d.index = new Index({ objekte: d.objekte });
      var t = d.index.fang([e - d.e, n - d.n], tol, arten, null, alle), welt_ = function (p) { return [d.e + p[0], d.n + p[1]]; }; da.push(d);
      if (!t || best && (best.art !== "naechst" && t.art === "naechst" || (best.art === "naechst") === (t.art === "naechst") && best.d <= t.d)) return; // Punkte vor Linien
      best = { art: t.art, d: t.d, p: welt_(t.p), linie: t.seg ? [welt_(t.seg.a), welt_(t.seg.b)] : null };
    });
    if (!best) return null;
    da.forEach(function (d) { // Nachbarn auch aus der angrenzenden Kachel
      var x = best.p[0] - d.e, y = best.p[1] - d.n;
      d.index.nahe(x, y, 0.5, alle).forEach(function (s) {
        var dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], k = Math.max(0, Math.min(1, ((x - s.a[0]) * dx + (y - s.a[1]) * dy) / (dx * dx + dy * dy || 1e-9)));
        if (Math.hypot(s.a[0] + k * dx - x, s.a[1] + k * dy - y) < 0.005 && nr.indexOf(s.o.name) < 0) nr.push(s.o.name);
      });
    });
    best.name = (nr.length > 1 ? "Flurstücke " : "Flurstück ") + nr.sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); }).join(", ");
    return best;
  };
  var alles = { AB: AB, Geo: Geo, flurLesen: flurLesen, imBild: imBild, stufe: stufe };
  if (typeof module === "object" && module.exports) module.exports = alles; else welt.Geobasis = alles;
})(typeof window === "undefined" ? globalThis : window);
