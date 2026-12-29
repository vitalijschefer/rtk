/* Nur im Browser (Webseite und Baufeldplaner). Luftbild und Flurstücke kommen direkt von Geobasis NRW, dieselben Adressen wie in Geobasis.java */
window.GeoAdresse = function (n) {
  var z = n.match(/\d+/g).map(Number), luft = n[0] === "l", k = luft ? z.shift() : 256, b = [z[0] * k, z[1] * k, z[0] * k + k, z[1] * k + k].join(","), ks = "http://www.opengis.net/def/crs/EPSG/0/25832";
  return luft ? "https://www.wms.nrw.de/geobasis/wms_nw_dop?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=nw_dop_rgb&STYLES=&CRS=EPSG:25832&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg&BBOX=" + b : "https://ogc-api.nrw.de/lika/v1/collections/flurstueck/items?f=json&limit=1000&crs=" + ks + "&bbox-crs=" + ks + "&bbox=" + b;
};
