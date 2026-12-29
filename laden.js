/* Ladebild für die Verbindung zur Station. App und Planer zeigen dasselbe Bild, damit der Wechsel nicht auffällt.
   Bewegung nur mit SVG-Mitteln, ohne Formatregeln, damit es unter jeder Browsersperre läuft. */
(function () {
  "use strict";
  function weg(p, id, dauer, ab) { // Linie, die sich selbst zeichnet
    return '<path d="' + p + '" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"><animate attributeName="stroke-dashoffset" from="100" to="0" dur="' + dauer + 's" begin="' + ab + 's" fill="freeze" calcMode="spline" keySplines=".3 0 .2 1" keyTimes="0;1"/></path>';
  }
  function bild() {
    var s = '<svg viewBox="0 0 320 300" width="100%" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">';
    // Gelände in Höhenlinien
    s += '<g stroke="#5f82a6" stroke-width="1.4" opacity=".75">' +
      weg("M14 246C62 214 104 262 160 250S262 214 306 240", 0, 1, 0) + weg("M30 268C80 240 112 280 162 270S256 240 292 262", 0, 1, .12) + weg("M58 288C96 266 122 294 164 288S232 268 262 282", 0, 1, .24) + "</g>";
    // Wellen am Boden
    for (var i = 0; i < 3; i++) s += '<ellipse cx="160" cy="250" rx="8" ry="3" stroke="#ff4d78" stroke-width="2" opacity="0"><animate attributeName="rx" values="8;92" dur="2.4s" begin="' + (0.9 + i * 0.8) + 's" repeatCount="indefinite"/><animate attributeName="ry" values="3;27" dur="2.4s" begin="' + (0.9 + i * 0.8) + 's" repeatCount="indefinite"/><animate attributeName="opacity" values=".9;0" dur="2.4s" begin="' + (0.9 + i * 0.8) + 's" repeatCount="indefinite"/></ellipse>';
    // Satelliten mit laufendem Signal zum Empfänger
    [[52, 56, -28, 0.5], [160, 28, 0, 0.7], [268, 56, 28, 0.9]].forEach(function (q) {
      s += '<g opacity="0"><animate attributeName="opacity" to="1" dur=".4s" begin="' + q[3] + 's" fill="freeze"/>' +
        '<path d="M' + q[0] + " " + (q[1] + 14) + "L160 " + (q[0] === 160 ? 112 : 118) + '" stroke="#9dc3e8" stroke-width="2" stroke-dasharray="2 9"><animate attributeName="stroke-dashoffset" values="22;0" dur=".9s" repeatCount="indefinite"/></path>' +
        '<g transform="translate(' + q[0] + " " + q[1] + ") rotate(" + q[2] + ')" stroke="#fff" stroke-width="2"><rect x="-6" y="-7" width="12" height="14" rx="2" fill="#123451"/><path d="M-6 0h-5M6 0h5M-23-6h12V6h-12zM11-6h12V6H11zM-17-6V6M17-6V6"/></g></g>';
    });
    // Stab setzt sich auf den Boden
    s += '<g stroke="#fff" stroke-width="4"><animateTransform attributeName="transform" type="translate" values="0 -60;0 4;0 0" keyTimes="0;.75;1" dur=".7s" fill="freeze" calcMode="spline" keySplines=".4 0 .8 .6;.2 0 .4 1"/><animate attributeName="opacity" values="0;1" dur=".3s" fill="freeze"/>' +
      '<path d="M160 158v90"/><path d="M130 146v-8a18 18 0 0 1 18-18h24a18 18 0 0 1 18 18v8z" fill="#123451"/><path d="M145 146v12h30v-12" fill="#123451"/><circle cx="160" cy="134" r="3" fill="#5fd08b" stroke="none"><animate attributeName="opacity" values="1;.15;1" dur="1.1s" repeatCount="indefinite"/></circle></g></svg>';
    return s;
  }
  window.RtkLaden = { bild: bild };
})();
