// The page shown inside the market map: Leaflet + OpenStreetMap tiles (free, no key; keep the attribution).
// The app and the page talk with small JSON messages:
//   page → app: {type:'ready'}, {type:'select', id}
//   app → page: {type:'markets', markets:[...]}, {type:'select', id}
import { LEAFLET_JS, LEAFLET_CSS } from '../lib/leafletSource';

export function mapHtml() {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>${LEAFLET_CSS}
html,body,#map{height:100%;margin:0;background:#E1E8E1;font-family:system-ui,sans-serif}
.pin{width:16px;height:16px;border-radius:50%;background:#B4533A;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.pin.national{width:20px;height:20px;background:#7A3B2A}
.pin.sel{width:24px;height:24px;background:#385B35;border-width:4px}
.leaflet-tooltip.lbl{direction:rtl;font-weight:700;font-size:12px;color:#263D2B;border-radius:8px;padding:2px 8px}
.leaflet-tooltip.lbl.sel{background:#385B35;color:#fff;border-color:#385B35}
.legend{position:absolute;left:10px;bottom:18px;z-index:500;background:#fff;border-radius:8px;padding:4px 8px;font-size:11px;direction:rtl;color:#263D2B;box-shadow:0 1px 3px rgba(0,0,0,.2)}
.legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin:0 4px -1px 4px}
</style></head><body><div id="map"></div>
<div class="legend"><i style="background:#7A3B2A"></i>سوق وطني <i style="background:#B4533A"></i>سوق جهوي <i style="background:#385B35"></i>المختار</div>
<script>${LEAFLET_JS}</script>
<script>
(function(){
  var map = L.map('map', { zoomControl: true, attributionControl: true }).setView([34.6, 9.7], 6);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);
  var layer = L.layerGroup().addTo(map), markers = {}, data = [], selected = null;

  function send(msg) {
    var s = JSON.stringify(msg);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else window.parent.postMessage(s, '*');
  }
  function icon(m) {
    var cls = 'pin ' + (m.id === selected ? 'sel' : m.interest === 'national' ? 'national' : '');
    var size = m.id === selected ? 32 : m.interest === 'national' ? 26 : 22;
    return L.divIcon({ className: '', html: '<div class="' + cls + '"></div>', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
  }
  function label(m, mk) {
    mk.unbindTooltip();
    var sel = m.id === selected;
    mk.bindTooltip(m.short_name_ar, { direction: 'top', offset: [0, -12], className: 'lbl' + (sel ? ' sel' : ''),
      permanent: sel || data.length <= 12 });
  }
  function draw(fit) {
    layer.clearLayers(); markers = {};
    data.forEach(function (m) {
      var mk = L.marker([m.lat, m.lng], { icon: icon(m), zIndexOffset: m.id === selected ? 1000 : 0 });
      mk.on('click', function () { send({ type: 'select', id: m.id }); });
      label(m, mk);
      mk.addTo(layer); markers[m.id] = mk;
    });
    if (fit && data.length) {
      if (data.length === 1) map.setView([data[0].lat, data[0].lng], 11);
      else map.fitBounds(L.latLngBounds(data.map(function (m) { return [m.lat, m.lng]; })), { padding: [30, 30], maxZoom: 11 });
    }
  }
  function select(id, fly) {
    selected = id;
    data.forEach(function (m) {
      var mk = markers[m.id]; if (!mk) return;
      mk.setIcon(icon(m)); mk.setZIndexOffset(m.id === id ? 1000 : 0); label(m, mk);
    });
    var s = data.filter(function (m) { return m.id === id; })[0];
    if (s && fly && !map.getBounds().pad(-0.1).contains([s.lat, s.lng])) map.panTo([s.lat, s.lng]);
  }
  function handle(raw) {
    var msg; try { msg = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return; }
    if (!msg || !msg.type) return;
    if (msg.type === 'markets') { data = msg.markets || []; selected = msg.selected || selected; draw(true); }
    if (msg.type === 'select') select(msg.id, true);
  }
  window.addEventListener('message', function (e) { handle(e.data); });
  document.addEventListener('message', function (e) { handle(e.data); }); // Android WebView
  window.hassadaMap = handle;
  send({ type: 'ready' });
})();
</script></body></html>`;
}
