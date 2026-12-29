/* Bewegte Erklärung: am D-RTK 2 die Betriebsart 3 (Handgerät) erkennen und einstellen.
   Quelle: DJI, D-RTK 2 Mobile Station User Guide v2.0 (2020.05), S. 4 bis 6, und Aufdruck am Gerät. Ein- und Ausschalten nach Angabe aus der Praxis:
   kurz drücken, sofort noch einmal länger. Zeichnung nach Fotos vom Gerät, Tasten vergrößert. */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); }, NS = "http://www.w3.org/2000/svg", teile = {}, start = 0, laeuft = false;
  var AN = 160, ART = 206, GRUEN = "#2fbf5b", GELB = "#f5b301", ROT = "#e5382b", AUS = "#51626f", DAUER = 14;
  function neu(name, typ, werte, text) { var e = document.createElementNS(NS, typ); Object.keys(werte).forEach(function (k) { e.setAttribute(k, werte[k]); }); if (text) e.textContent = text; $("stabBild").appendChild(e); teile[name] = e; }
  function setz(name, werte, text) { var e = teile[name]; Object.keys(werte).forEach(function (k) { e.setAttribute(k, werte[k]); }); if (text !== undefined && e.textContent !== text) e.textContent = text; }
  function aufbau() {
    neu("stange", "path", { d: "M142 196h36v34h-36z", class: "sStange" }); neu("hals", "path", { d: "M106 150h108v42q0 8-10 10h-88q-10-2-10-10z", class: "sKopf" });
    neu("kopf", "path", { d: "M38 84L42 20Q44 6 58 6H262Q276 6 278 20L282 84L277 100Q275 105 268 106L250 109L236 146Q234 152 228 152H92Q86 152 84 146L70 109L52 106Q45 105 43 100Z", class: "sKopf" }); neu("naht", "path", { d: "M38 84H282", class: "sNaht" });
    neu("schild", "rect", { x: 56, y: 18, width: 208, height: 56, rx: 2, class: "sSchild" }); neu("name", "text", { x: 64, y: 33, class: "sName" }, "D-RTK 2"); neu("zeilen", "path", { d: "M64 40H256M64 48H142M64 55H150M64 62H136M164 48H240M164 55H248M164 62H232", class: "sZeilen" });
    neu("feld", "rect", { x: 88, y: 98, width: 144, height: 53, rx: 5, class: "sFeld" });
    [["v", 114], ["a", AN], ["b", ART]].forEach(function (k) { neu("k" + k[0], "rect", { x: k[1] - 13, y: 102, width: 26, height: 26, rx: 6, class: "sTaste" }); neu("l" + k[0], "rect", { x: k[1] - 5, y: 134, width: 10, height: 13, rx: 2, class: "sLicht", fill: k[0] === "v" ? ROT : k[0] === "a" ? GRUEN : AUS }); });
    neu("zv", "path", { d: "M107 118a8 8 0 0 1 14 0M110 121a4.500 4.500 0 0 1 8 0M114 123v0.100", class: "sZeichen" }); neu("za", "path", { d: "M155 110a7.500 7.500 0 1 0 10 0M160 107v8", class: "sZeichen" }); neu("zb", "text", { x: ART, y: 121, "text-anchor": "middle", class: "sM" }, "M");
    neu("schein", "circle", { cy: 140, r: 13, class: "sSchein" }); neu("ring", "circle", { cy: 115, r: 19, class: "sRing", "stroke-dasharray": "120" });
    neu("finger", "path", { d: "M0 0c6 0 9 4 9 9v20l14 6q7 3 5 11l-5 26h-28l-14-20q-3-6 3-8 5-1 8 4V9c0-5 2-9 8-9z", class: "sFinger" });
    neu("zahl", "text", { x: 268, y: 190, "text-anchor": "middle", class: "sZahl" }); neu("wort", "text", { x: 268, y: 212, "text-anchor": "middle", class: "sWort" });
  }
  /* Finger von oben, damit die Lichter unter den Tasten frei bleiben. drueckt 0 bis 1, halten: Anteil der Haltezeit */
  function finger(x, da, drueckt, halten) { setz("finger", { transform: "translate(" + (x + 6 * (1 - drueckt)) + " " + (105 + 8 * drueckt) + ") rotate(205)", opacity: da }); setz("ring", { cx: x, opacity: halten > 0 ? 1 : 0, "stroke-dashoffset": 120 * (1 - Math.min(1, halten)) }); }
  /* n-mal grün blinken ab t = 0, dazu mitzählen */
  function blinke(t, n) { var i = Math.floor(t / 0.8), an = t >= 0 && i < n && t - i * 0.8 < 0.45; return { an: an, zahl: t < 0 ? 0 : Math.min(n, i + 1) }; }
  function rampe(t, a, b) { return Math.max(0, Math.min(1, (t - a) / (b - a))); }
  /* Ein Durchlauf: falsche Betriebsart, M halten, kurz drücken, warten, dreimal grün */
  function bild(t) {
    var vor = blinke(t - 0.5, 2), nach = blinke(t - 9.2, 3), halt = t > 3.6 && t < 5.9, kurz = t > 6.6 && t < 6.85, gelb = t > 5.6 && t < 8.9, b = gelb ? GELB : vor.an && t < 3 || nach.an ? GRUEN : AUS;
    finger(ART, rampe(t, 2.9, 3.4) * (1 - rampe(t, 7.1, 7.5)), halt || kurz ? 1 : 0, halt ? (t - 3.6) / 2 : 0);
    setz("lb", { fill: b }); setz("schein", { cx: ART, fill: b, opacity: b === AUS ? 0 : 0.35 });
    var z = t < 3 ? vor.zahl : nach.zahl, fertig = t > 11.4; setz("zahl", { class: "sZahl" + (t < 3 ? " falsch" : "") }, z ? z + "×" : "");
    setz("wort", { class: "sWort" + (fertig ? " richtig" : "") }, t < 3 ? (t > 1.8 ? "falsch" : "") : t < 5.9 ? "2 s halten" : t < 7.1 ? "1× kurz" : t < 8.9 ? "2 s warten" : fertig ? "richtig" : "");
  }
  function takt(z) {
    if (!$("stabHilfe").open) { laeuft = false; return; }
    if (!start) start = z; bild(Math.max(0, (z - start) / 1000) % DAUER); requestAnimationFrame(takt);
  }
  $("stabFrage").onclick = $("stabFrage2").onclick = function () {
    if (!teile.kopf) aufbau(); $("stabHilfe").showModal(); start = 0;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return bild(11.3); // Standbild: dreimal grün
    bild(0); if (!laeuft) { laeuft = true; requestAnimationFrame(takt); }
  };
  $("stabZu").onclick = function () { $("stabHilfe").close(); };
  window.rtkStabBild = function (t) { start = performance.now() - t * 1000; bild(t); }; // nur zum Prüfen
})();
