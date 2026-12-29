/* Liniensymbole wie in der Handyansicht des Baufeldplaners (baustelle_i.js), dazu reg, pfeil, uhr, zahn, fp, hfp, blatt und neu */
(function (welt) {
  "use strict";
  var ICO = {
    karte: '<path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6-14v17"/>',
    liste: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1"/>',
    ebenen: '<path d="m12 3 9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5"/>',
    stand: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/><circle cx="12" cy="12" r="1.500" fill="currentColor"/>',
    links: '<path d="m15 5-7 7 7 7"/>',
    auf: '<path d="M3 19V5h6l2 3h10v11z"/>',
    zu: '<path d="M5 5l14 14M19 5 5 19"/>',
    undo: '<path d="M4 9h11a5 5 0 0 1 0 10h-4M8 5 4 9l4 4"/>',
    teil: '<path d="M12 15V3M7 8l5-5 5 5M5 12v9h14v-9"/>',
    tonne: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    haken: '<path d="m5 13 4 4L19 7"/>',
    reg: '<path d="M12 21s7-6.200 7-11.500a7 7 0 1 0-14 0C5 14.800 12 21 12 21z"/><path d="m9 9.500 2.200 2.200L15 7.800"/>',
    pfeil: '<path d="M12 20V4m-6 6 6-6 6 6"/>',
    fp: '<path d="M12 4 21 19.500H3z"/><circle cx="12" cy="14.500" r="1.300" fill="currentColor"/>',
    hfp: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16"/>',
    blatt: '<path d="M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h7"/>',
    neu: '<path d="M20 12a8 8 0 1 1-2.500-5.800M20 3v5h-5"/>',
    uhr: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    zahn: '<path d="M10.43 5.18L10.65 2.39L13.35 2.39L13.57 5.18L15.71 6.06L17.84 4.25L19.75 6.16L17.94 8.29L18.82 10.43L21.61 10.65L21.61 13.35L18.82 13.57L17.94 15.71L19.75 17.84L17.84 19.75L15.71 17.94L13.57 18.82L13.35 21.61L10.65 21.61L10.43 18.82L8.29 17.94L6.16 19.75L4.25 17.84L6.06 15.71L5.18 13.57L2.39 13.35L2.39 10.65L5.18 10.43L6.06 8.29L4.25 6.16L6.16 4.25L8.29 6.06z"/><circle cx="12" cy="12" r="3.1"/>'
  };
  /* davor: Symbol vor den vorhandenen Inhalt setzen, sonst Inhalt ersetzen */
  function setze(e, k, davor) {
    if (!davor && e.dataset.zeigt === k) return;
    var s = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[k] + "</svg>";
    if (davor) e.insertAdjacentHTML("afterbegin", s); else { e.innerHTML = s; e.dataset.zeigt = k; }
  }
  welt.Zeichen = { setze: setze };
})(this);
