// Market map on the phone: the map page runs in a WebView (works in Expo Go, no API key).
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { mapHtml } from './mapHtml';

const pick = ms => ms.map(({ id, short_name_ar, lat, lng, interest }) => ({ id, short_name_ar, lat, lng, interest }));

export default function MarketMap({ markets, selectedId, onSelect, height = 360 }) {
  const web = useRef(null);
  const [ready, setReady] = useState(false);
  const html = useMemo(() => mapHtml(), []);
  const post = msg => web.current?.injectJavaScript(`window.hassadaMap && window.hassadaMap(${JSON.stringify(JSON.stringify(msg))}); true;`);

  const key = markets.map(m => m.id).join(',');
  useEffect(() => { if (ready) post({ type: 'markets', markets: pick(markets), selected: selectedId }); }, [ready, key]); // eslint-disable-line
  useEffect(() => { if (ready && selectedId) post({ type: 'select', id: selectedId }); }, [ready, selectedId]);

  return (
    <View style={{ height, borderRadius: 22, overflow: 'hidden', marginTop: 14, backgroundColor: '#E1E8E1' }}>
      <WebView ref={web} originWhitelist={['*']} source={{ html, baseUrl: 'https://hassada.local/' }}
        onMessage={e => {
          let msg; try { msg = JSON.parse(e.nativeEvent.data); } catch { return; }
          if (msg.type === 'ready') setReady(true);
          if (msg.type === 'select') onSelect?.(msg.id);
        }}
        nestedScrollEnabled javaScriptEnabled domStorageEnabled style={{ backgroundColor: 'transparent' }} />
    </View>
  );
}
