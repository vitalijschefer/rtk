/* Zeichnet die Planung. Dieselbe Darstellung gilt für die Karte und für den Nahbereich beim Aufsuchen.
   Ansicht v: { x, y } Mitte in m, { s } Bildpunkte je m, { w } Blickrichtung in rad, { cx, cy } Bildmitte. */
(function (welt) {
  "use strict";
  var FARBE = { be: "#1d6fa5", grenze: "#c2185b", grube: "#a04a08", bau: "#1f2937", punkt: "#1f2937", plan: "#8d99a5" }, REIHE = ["plan", "grenze", "grube", "bau", "be", "punkt"];
  var ROT = "#d9003a", GRUEN = "#1f6b43", GELB = "#8a4b00", BLAU = "#123557", LILA = "#6b2fa0";

  function Bild(plan) { // einmal je Plan: Pfade in Metern
    var b = this; this.plan = plan; this.pfad = {}; this.voll = new Path2D(); this.box = null;
    plan.objekte.forEach(function (o) {
      var p = b.pfad[o.eb] || (b.pfad[o.eb] = new Path2D());
      o.pfad = new Path2D();
      if (o.p.length > 1) { o.p.forEach(function (q, i) { if (i) o.pfad.lineTo(q[0], q[1]); else o.pfad.moveTo(q[0], q[1]); }); if (o.zu) o.pfad.closePath(); p.addPath(o.pfad); if (o.zu && o.eb === "be") b.voll.addPath(o.pfad); }
      var x = o.p.map(function (q) { return q[0]; }), y = o.p.map(function (q) { return q[1]; }), k = [Math.min.apply(null, x), Math.min.apply(null, y), Math.max.apply(null, x), Math.max.apply(null, y)];
      o.box = k;
      if (o.eb !== "plan") b.box = b.box ? [Math.min(b.box[0], k[0]), Math.min(b.box[1], k[1]), Math.max(b.box[2], k[2]), Math.max(b.box[3], k[3])] : k;
    });
    if (!this.box) this.box = plan.objekte.reduce(function (m, o) { var k = o.box; return m ? [Math.min(m[0], k[0]), Math.min(m[1], k[1]), Math.max(m[2], k[2]), Math.max(m[3], k[3])] : k; }, null);
  }
  function bild(v, p) { var dx = p[0] - v.x, dy = p[1] - v.y, c = Math.cos(v.w || 0), s = Math.sin(v.w || 0); return [v.cx + v.s * (dx * c - dy * s), v.cy - v.s * (dy * c + dx * s)]; }
  function welt_(v, x, y) { var a = (x - v.cx) / v.s, b = (v.cy - y) / v.s, c = Math.cos(v.w || 0), s = Math.sin(v.w || 0); return [v.x + a * c + b * s, v.y - a * s + b * c]; }
  function flaeche(c) { // Leinwand auf Bildpunkte des Geräts bringen
    var q = window.devicePixelRatio || 1, B = c.clientWidth, H = c.clientHeight, g = c.getContext("2d");
    if (c.width !== Math.round(B * q) || c.height !== Math.round(H * q)) { c.width = Math.round(B * q); c.height = Math.round(H * q); }
    g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, B, H);
    return { g: g, q: q, B: B, H: H };
  }
  Bild.prototype.male = function (f, v, an, namen, hell) { // hell: weißer Saum, damit die Linien auf dem Luftbild zu sehen sind
    var g = f.g, b = this, c = Math.cos(v.w || 0), s = Math.sin(v.w || 0), q = f.q * v.s;
    g.save(); g.setTransform(q * c, -q * s, -q * s, -q * c, f.q * v.cx + q * (-c * v.x + s * v.y), f.q * v.cy + q * (s * v.x + c * v.y));
    g.lineJoin = "round";
    REIHE.forEach(function (e) {
      if (!b.pfad[e] || an[e] === false) return;
      if (e === "be") { g.fillStyle = "rgba(29,111,165,.12)"; g.fill(b.voll); }
      if (hell) { g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = (e === "plan" ? 3 : 5) / v.s; g.stroke(b.pfad[e]); }
      g.strokeStyle = FARBE[e]; g.lineWidth = (e === "plan" ? 1 : 2) / v.s; g.stroke(b.pfad[e]);
    });
    g.restore();
    b.plan.objekte.forEach(function (o) { if (o.p.length === 1 && an[o.eb] !== false) { var p = bild(v, o.p[0]); g.strokeStyle = FARBE[o.eb]; g.lineWidth = 2; g.beginPath(); g.moveTo(p[0] - 6, p[1]); g.lineTo(p[0] + 6, p[1]); g.moveTo(p[0], p[1] - 6); g.lineTo(p[0], p[1] + 6); g.stroke(); } });
    if (!namen) return;
    var belegt = []; g.font = "600 13px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 4; g.strokeStyle = "rgba(255,255,255,.9)";
    b.plan.objekte.forEach(function (o) { // Namen nur, wo Platz ist
      if (o.eb === "plan" || an[o.eb] === false) return;
      var p = bild(v, [(o.box[0] + o.box[2]) / 2, (o.box[1] + o.box[3]) / 2]), gross = Math.max(o.box[2] - o.box[0], o.box[3] - o.box[1]) * v.s, n = g.measureText(o.name).width;
      if (o.p.length === 1) { p = bild(v, o.p[0]); p[1] += 16; if (v.s < 6) return; } else if (gross < n * 0.8 || !o.zu) return;
      if (p[0] < 0 || p[1] < 0 || p[0] > f.B || p[1] > f.H) return;
      if (belegt.some(function (k) { return Math.abs(k[0] - p[0]) < (k[2] + n) / 2 + 4 && Math.abs(k[1] - p[1]) < 17; })) return;
      belegt.push([p[0], p[1], n]); g.strokeText(o.name, p[0], p[1]); g.fillStyle = FARBE[o.eb]; g.fillText(o.name, p[0], p[1]);
    });
  };
  function zeichenFang(g, p, art) { // dieselben Zeichen wie im Planer
    g.save(); g.translate(p[0], p[1]); g.strokeStyle = ROT; g.fillStyle = "rgba(255,255,255,.75)"; g.lineWidth = 3; g.beginPath();
    if (art === "mitte") { g.moveTo(0, -11); g.lineTo(11, 9); g.lineTo(-11, 9); g.closePath(); g.fill(); }
    else if (art === "schnitt") { g.moveTo(-9, -9); g.lineTo(9, 9); g.moveTo(9, -9); g.lineTo(-9, 9); }
    else if (art === "zentrum") { g.arc(0, 0, 11, 0, 7); g.fill(); g.moveTo(3, 0); g.arc(0, 0, 3, 0, 7); }
    else if (art === "lot") { g.moveTo(-9, -11); g.lineTo(-9, 9); g.lineTo(11, 9); }
    else if (art === "naechst") { g.moveTo(0, -11); g.lineTo(11, 0); g.lineTo(0, 11); g.lineTo(-11, 0); g.closePath(); g.fill(); }
    else { g.rect(-9, -9, 18, 18); g.fill(); }
    g.stroke(); g.restore();
  }
  function zeichenIch(g, p, blick, genau) {
    g.save(); g.translate(p[0], p[1]); g.fillStyle = genau ? BLAU : GELB; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath();
    if (blick !== null) { g.rotate(blick); g.moveTo(0, -13); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); g.closePath(); } else g.arc(0, 0, 8, 0, 7);
    g.fill(); g.stroke(); g.restore();
  }
  function zeichenMarkiert(g, p, gewaehlt, fest) { // Festpunkt: grünes Dreieck, sonst grüner Haken
    g.save(); g.translate(p[0], p[1]); if (gewaehlt) { g.strokeStyle = ROT; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 15, 0, 7); g.stroke(); } g.fillStyle = GRUEN; g.strokeStyle = "#fff"; g.lineWidth = 2; g.lineJoin = "round"; g.beginPath();
    if (fest) { g.moveTo(0, -13); g.lineTo(12, 8); g.lineTo(-12, 8); g.closePath(); g.fill(); g.stroke(); g.fillStyle = "#fff"; g.beginPath(); g.arc(0, 0, 2.5, 0, 7); g.fill(); g.restore(); return; }
    g.arc(0, 0, 10, 0, 7); g.fill(); g.stroke();
    g.lineWidth = 2.5; g.beginPath(); g.moveTo(-4, 0); g.lineTo(-1, 4); g.lineTo(5, -4); g.stroke(); g.restore();
  }
  /* Gewählte Linie kräftig, ihre Verlängerung gestrichelt über das ganze Bild */
  function zeichenFlucht(g, f, v, l) {
    var a = bild(v, l[0]), b = bild(v, l[1]), dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy); if (n < 1e-6) return;
    dx /= n; dy /= n; var t = (f.B / 2 - a[0]) * dx + (f.H / 2 - a[1]) * dy, w = f.B + f.H, x = Math.max(0, t - w), y = Math.min(n, t + w);
    function strich(s, e) { g.beginPath(); g.moveTo(a[0] + s * dx, a[1] + s * dy); g.lineTo(a[0] + e * dx, a[1] + e * dy); g.stroke(); }
    g.save(); g.strokeStyle = ROT; g.lineWidth = 2; g.setLineDash([10, 7]); strich(t - w, t + w);
    g.setLineDash([]); g.lineWidth = 5; if (y > x) strich(x, y); g.restore();
  }
  function zeichenSoll(g, p, gut) { g.save(); g.strokeStyle = gut ? GRUEN : ROT; g.lineWidth = 3; g.beginPath(); g.arc(p[0], p[1], 9, 0, 7); g.moveTo(p[0] + 2, p[1]); g.arc(p[0], p[1], 2, 0, 7); g.stroke(); g.restore(); }

  function zeichenAmtlich(g, p, art) { // Dreieck: Lagefestpunkt, Kreis mit Strich: Höhenfestpunkt
    g.save(); g.translate(p[0], p[1]); g.strokeStyle = LILA; g.fillStyle = "#fff"; g.lineWidth = 2.5; g.lineJoin = "round"; g.beginPath();
    if (art === "lage") { g.moveTo(0, -11); g.lineTo(10, 7); g.lineTo(-10, 7); g.closePath(); } else g.arc(0, 0, 7, 0, 7);
    g.fill(); g.stroke(); g.beginPath(); if (art === "lage") { g.fillStyle = LILA; g.arc(0, 1, 2, 0, 7); g.fill(); } else { g.moveTo(-7, 0); g.lineTo(7, 0); g.stroke(); } g.restore();
  }

  function zeichenNord(g, x, y, w) { // Nordzeiger, wenn die Karte gedreht ist
    g.save(); g.translate(x, y); g.fillStyle = "#fff"; g.shadowColor = "rgba(18,52,81,.3)"; g.shadowBlur = 6; g.beginPath(); g.arc(0, 0, 21, 0, 7); g.fill(); g.shadowBlur = 0; g.rotate(-w);
    [[ROT, -14], ["#9fb0bf", 14]].forEach(function (z) { g.fillStyle = z[0]; g.beginPath(); g.moveTo(0, z[1]); g.lineTo(5, 0); g.lineTo(-5, 0); g.fill(); }); g.restore();
  }

  /* Schieben mit einem, Zoomen mit zwei Fingern, Antippen und langes Drücken melden die Stelle in m */
  function bedienen(c, v, vorher, geaendert, tipp, lang) {
    var f = new Map(), weit = 0, viele = false, uhr = 0;
    function mitte() { var a = Array.from(f.values()); return a.reduce(function (m, p) { return [m[0] + p[0] / a.length, m[1] + p[1] / a.length]; }, [0, 0]); }
    function spanne() { var a = Array.from(f.values()); return a.length < 2 ? 0 : Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); }
    function ort(e) { var r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    c.addEventListener("pointerdown", function (e) { c.setPointerCapture(e.pointerId); if (!f.size) { weit = 0; viele = false; } f.set(e.pointerId, ort(e)); if (f.size > 1) viele = true; clearTimeout(uhr); if (!viele) uhr = setTimeout(function () { var p = f.get(e.pointerId); if (!p || viele || weit >= 8) return; viele = true; lang(welt_(v, p[0], p[1])); }, 550); }); // danach zählt es nicht mehr als Tipp
    c.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    c.addEventListener("pointermove", function (e) {
      if (!f.has(e.pointerId)) return;
      var a = mitte(), sa = spanne(); f.set(e.pointerId, ort(e)); var b = mitte(), sb = spanne();
      weit += Math.hypot(b[0] - a[0], b[1] - a[1]); if (!viele && weit < 8) return; vorher();
      if (sa && sb) zoom(v, sb / sa, a);
      v.x -= (b[0] - a[0]) / v.s; v.y += (b[1] - a[1]) / v.s; geaendert();
    });
    function ende(e) { var p = f.get(e.pointerId); if (!p) return; f.delete(e.pointerId); clearTimeout(uhr); if (e.type === "pointerup" && !viele && weit < 8) tipp(welt_(v, p[0], p[1])); }
    c.addEventListener("pointerup", ende); c.addEventListener("pointercancel", ende);
    c.addEventListener("wheel", function (e) { e.preventDefault(); vorher(); zoom(v, e.deltaY < 0 ? 1.25 : 0.8, ort(e)); geaendert(); }, { passive: false });
  }
  function zoom(v, k, p) { p = p || [v.cx, v.cy]; var a = welt_(v, p[0], p[1]), s = Math.max(0.2, Math.min(400, v.s * k)); v.s = s; var b = welt_(v, p[0], p[1]); v.x += a[0] - b[0]; v.y += a[1] - b[1]; }

  welt.Karte = { nord: zeichenNord, Bild: Bild, bild: bild, flaeche: flaeche, bedienen: bedienen, zoom: zoom, fang: zeichenFang, ich: zeichenIch, markiert: zeichenMarkiert, soll: zeichenSoll, flucht: zeichenFlucht, amtlich: zeichenAmtlich, FARBE: FARBE };
})(this);
