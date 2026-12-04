// Market map in the browser: the map page runs in an iframe.
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { mapHtml } from './mapHtml';

const pick = ms => ms.map(({ id, short_name_ar, lat, lng, interest }) => ({ id, short_name_ar, lat, lng, interest }));

export default function MarketMap({ markets, selectedId, onSelect, height = 360 }) {
  const frame = useRef(null);
  const [ready, setReady] = useState(false);
  const html = useMemo(() => mapHtml(), []);
  const post = msg => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), '*');

  useEffect(() => {
    const onMessage = e => {
      if (e.source !== frame.current?.contentWindow) return;
      let msg; try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'ready') setReady(true);
      if (msg.type === 'select') onSelect?.(msg.id);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onSelect]);

  const key = markets.map(m => m.id).join(',');
  useEffect(() => { if (ready) post({ type: 'markets', markets: pick(markets), selected: selectedId }); }, [ready, key]); // eslint-disable-line
  useEffect(() => { if (ready && selectedId) post({ type: 'select', id: selectedId }); }, [ready, selectedId]);

  return (
    <View style={{ height, borderRadius: 22, overflow: 'hidden', marginTop: 14, backgroundColor: '#E1E8E1' }}>
      <iframe ref={frame} srcDoc={html} title="خريطة الأسواق" style={{ border: 0, width: '100%', height: '100%' }} />
    </View>
  );
}
