/* Unveraendert aus dem Baufeldplaner uebernommen (qa/dxf_uebernehmen.py), nicht von Hand aendern. */
(function (welt) {
"use strict";
function dxfPlan(text) {
  const L = text.split(/\r\n|\r|\n/);
  const pairs = [];
  for (let i = 0; i + 1 < L.length; i += 2) pairs.push([L[i].trim(), L[i + 1]]);

  // Abschnitte grob trennen
  const blocks = {}; // name -> {base:[x,y], ents:[startIdx,endIdx]}
  let entStart = -1, entEnd = pairs.length;
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i][0] === "2" && pairs[i][1].trim() === "ENTITIES") entStart = i + 1;
    if (pairs[i][0] === "2" && pairs[i][1].trim() === "BLOCKS") { /* Start */ }
  }
  // BLOCK-Definitionen sammeln
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i][0] === "0" && pairs[i][1].trim() === "BLOCK") {
      let j = i + 1, name = null, bx = 0, by = 0;
      while (j < pairs.length && pairs[j][0] !== "0") {
        const [c, v] = pairs[j];
        if (c === "2") name = v.trim(); else if (c === "10") bx = parseFloat(v); else if (c === "20") by = parseFloat(v);
        j++;
      }
      const s = j;
      let depth = 0, k = j;
      while (k < pairs.length) {
        if (pairs[k][0] === "0" && pairs[k][1].trim() === "ENDBLK") break;
        k++;
      }
      if (name) blocks[name] = { base: [bx, by], s, e: k };
    }
    if (pairs[i][0] === "2" && pairs[i][1].trim() === "ENTITIES") { entStart = i + 1; }
  }
  // Ende der ENTITIES
  if (entStart >= 0) { let k = entStart; while (k < pairs.length && !(pairs[k][0] === "0" && pairs[k][1].trim() === "ENDSEC")) k++; entEnd = k; }

  const segs = {}; // layer -> [[x0,y0,x1,y1]]
  const texts = []; // {ly, roh, x, y, h, w(rad), ah 0 links/1 Mitte/2 rechts, av 0 Grundlinie/1 unten/2 Mitte/3 oben}
  const push = (lay, x0, y0, x1, y1) => { if (!(isFinite(x0) && isFinite(y0) && isFinite(x1) && isFinite(y1))) return; (segs[lay] || (segs[lay] = [])).push([x0, y0, x1, y1]); };

  // Transform: {tx,ty,sx,sy,rot(rad),cos,sin}
  function mk(tx, ty, sx, sy, rot) { const r = rot * Math.PI / 180; return { tx, ty, sx, sy, c: Math.cos(r), s: Math.sin(r) }; }
  function ap(T, x, y) { const lx = x * T.sx, ly = y * T.sy; return [T.tx + lx * T.c - ly * T.s, T.ty + lx * T.s + ly * T.c]; }
  function compose(P, C, base) { // P außen, C = lokaler INSERT, base = Blockbasis
    // Punkt p im Block: erst (p-base)*Cscale, rot C, +Cpos  → dann P anwenden
    return { apply: (x, y) => { const lx = (x - base[0]) * C.sx, ly = (y - base[1]) * C.sy;
      const cx = C.tx + lx * C.c - ly * C.s, cy = C.ty + lx * C.s + ly * C.c; return ap(P, cx, cy); } };
  }

  function walk(from, to, T, depth) {
    if (depth > 8) return;
    let i = from;
    while (i < to) {
      if (pairs[i][0] !== "0") { i++; continue; }
      const type = pairs[i][1].trim(); let j = i + 1;
      const rec = {};
      const read = () => { const d = {}; const verts = []; let vx = null, vy = null;
        while (j < to && pairs[j][0] !== "0") { const [c, v] = pairs[j]; (d[c] = d[c] || []).push(v); j++; } return d; };
      if (type === "LINE") {
        const d = {}; while (j < to && pairs[j][0] !== "0") { const [c, v] = pairs[j]; d[c] = v; j++; }
        const lay = (d["8"] || "0").trim();
        const [x0, y0] = T.apply(parseFloat(d["10"]), parseFloat(d["20"]));
        const [x1, y1] = T.apply(parseFloat(d["11"]), parseFloat(d["21"]));
        push(lay, x0, y0, x1, y1);
      } else if (type === "LWPOLYLINE") {
        let lay = "0", closed = false, elev = 0; const xs = [], ys = [];
        while (j < to && pairs[j][0] !== "0") { const [c, v] = pairs[j];
          if (c === "8") lay = v.trim(); else if (c === "70") closed = (parseInt(v) & 1) === 1;
          else if (c === "10") { xs.push(parseFloat(v)); if (pairs[j + 1] && pairs[j + 1][0] === "20") { ys.push(parseFloat(pairs[j + 1][1])); j++; } }
          j++; }
        for (let k = 0; k < xs.length - 1; k++) { const a = T.apply(xs[k], ys[k]), b = T.apply(xs[k + 1], ys[k + 1]); push(lay, a[0], a[1], b[0], b[1]); }
        if (closed && xs.length > 1) { const a = T.apply(xs[xs.length - 1], ys[ys.length - 1]), b = T.apply(xs[0], ys[0]); push(lay, a[0], a[1], b[0], b[1]); }
      } else if (type === "POLYLINE") {
        let lay = "0", closed = false;
        while (j < to && pairs[j][0] !== "0") { const [c, v] = pairs[j]; if (c === "8") lay = v.trim(); else if (c === "70") closed = (parseInt(v) & 1) === 1; j++; }
        const vs = [];
        while (j < to) {
          if (pairs[j][0] === "0" && pairs[j][1].trim() === "VERTEX") { j++; let x = 0, y = 0; while (j < to && pairs[j][0] !== "0") { const [c, v] = pairs[j]; if (c === "8") lay = v.trim(); else if (c === "10") x = parseFloat(v); else if (c === "20") y = parseFloat(v); j++; } vs.push([x, y]); }
          else if (pairs[j][0] === "0" && pairs[j][1].trim() === "SEQEND") { j++; break; } else break;
        }
        for (let k = 0; k < vs.length - 1; k++) { const a = T.apply(vs[k][0], vs[k][1]), b = T.apply(vs[k + 1][0], vs[k + 1][1]); push(lay, a[0], a[1], b[0], b[1]); }
        if (closed && vs.length > 1) { const a = T.apply(vs[vs.length - 1][0], vs[vs.length - 1][1]), b = T.apply(vs[0][0], vs[0][1]); push(lay, a[0], a[1], b[0], b[1]); }
      } else if (type === "ARC") {
        const d = {}; while (j < to && pairs[j][0] !== "0") { const [c, v] = pairs[j]; d[c] = v; j++; }
        const lay = (d["8"] || "0").trim(), cx = parseFloat(d["10"]), cy = parseFloat(d["20"]), r = parseFloat(d["40"]);
        let a0 = parseFloat(d["50"]) * Math.PI / 180, a1 = parseFloat(d["51"]) * Math.PI / 180; if (a1 < a0) a1 += 2 * Math.PI;
        const n = Math.max(4, Math.ceil((a1 - a0) / (Math.PI / 12)));
        let prev = null; for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; const p = T.apply(cx + r * Math.cos(a), cy + r * Math.sin(a)); if (prev) push(lay, prev[0], prev[1], p[0], p[1]); prev = p; }
      } else if (type === "INSERT") {
        const d = {}; while (j < to && pairs[j][0] !== "0") { const [c, v] = pairs[j]; d[c] = v; j++; }
        const name = (d["2"] || "").trim(), bl = blocks[name];
        if (bl) { const C = mk(parseFloat(d["10"] || 0), parseFloat(d["20"] || 0), parseFloat(d["41"] || 1), parseFloat(d["42"] || 1), parseFloat(d["50"] || 0));
          const inner = { apply: (x, y) => { const lx = (x - bl.base[0]) * C.sx, ly = (y - bl.base[1]) * C.sy;
            const cx = C.tx + lx * C.c - ly * C.s, cy = C.ty + lx * C.s + ly * C.c; return T.apply(cx, cy); } };
          walk(bl.s, bl.e, inner, depth + 1); }
      } else if (type === "TEXT" || type === "MTEXT" || type === "ATTRIB") {
        // Beschriftung (09.12.2026): Lage, Höhe und Drehung mit der Transformation des Blocks; ATTRIB folgt einem INSERT, ATTDEF (Vorlage im Block) nicht
        const d = {}; let mt = "";
        while (j < to && pairs[j][0] !== "0") { const [c, v] = pairs[j]; if (c === "3") mt += v; else if (!(c in d)) d[c] = v; j++; }
        const roh = type === "MTEXT" ? mt + (d["1"] || "") : (d["1"] || "");
        const unsichtbar = type === "ATTRIB" && (parseInt(d["70"] || 0) & 1) === 1;
        const hgt = parseFloat(d["40"]);
        if (roh.trim() && !unsichtbar && hgt > 0) {
          let x = parseFloat(d["10"]), y = parseFloat(d["20"]), rot = parseFloat(d["50"] || 0), ah = 0, av = 0;
          if (type === "MTEXT") {
            if (d["11"] !== undefined && d["21"] !== undefined) rot = Math.atan2(parseFloat(d["21"]), parseFloat(d["11"])) * 180 / Math.PI;
            const a = parseInt(d["71"] || 1); ah = (a - 1) % 3; av = a <= 3 ? 3 : a <= 6 ? 2 : 1;
          } else {
            const h72 = parseInt(d["72"] || 0), v73 = parseInt(d[type === "ATTRIB" ? "74" : "73"] || 0);
            if ((h72 || v73) && d["11"] !== undefined) { x = parseFloat(d["11"]); y = parseFloat(d["21"]); }
            ah = h72 === 1 || h72 === 4 ? 1 : h72 === 2 ? 2 : 0; av = h72 === 4 ? 2 : v73;
          }
          if (isFinite(x) && isFinite(y)) {
            const r = (isFinite(rot) ? rot : 0) * Math.PI / 180, p = T.apply(x, y), q = T.apply(x + Math.cos(r) * hgt, y + Math.sin(r) * hgt);
            texts.push({ ly: (d["8"] || "0").trim(), roh, x: p[0], y: p[1], h: Math.hypot(q[0] - p[0], q[1] - p[1]), w: Math.atan2(q[1] - p[1], q[0] - p[0]), ah, av, mtext: type === "MTEXT" });
          }
        }
      } else { j++; while (j < to && pairs[j][0] !== "0") j++; }
      i = j;
    }
  }
  const ident = { apply: (x, y) => [x, y] };
  if (entStart >= 0) walk(entStart, entEnd, ident, 0);

  const layers = Object.keys(segs);
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const l of layers) for (const s of segs[l]) { minx = Math.min(minx, s[0], s[2]); maxx = Math.max(maxx, s[0], s[2]); miny = Math.min(miny, s[1], s[3]); maxy = Math.max(maxy, s[1], s[3]); }
  return { layers, segs, texts, bounds: [minx, miny, maxx, maxy] };
}
function segInter(p1, p2, p3, p4) {
  const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
  if (Math.abs(d) < 1e-12) return null;
  const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
  const u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
  if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])];
  return null;
}
var alles = { dxfPlan: dxfPlan, segInter: segInter };
if (typeof module === "object" && module.exports) module.exports = alles; else welt.Dxf = alles;
})(this);
