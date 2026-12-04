// خريطة الأسواق · أسواق قريبة منك
// Real map (OpenStreetMap data, CARTO tiles) with every market pinned; no API key needed.
// "الاتجاهات" opens Google Maps for real directions.
import { useEffect, useMemo, useState } from 'react';
import { View, Pressable, Linking, Alert, Platform } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Map as MapIcon, List, Heart, Clock, Navigation, MessageCircle } from 'lucide-react-native';
import MarketMap from '../../components/MarketMap';
import Screen from '../../components/Screen';
import { T, Row, Card, Chip, Note, Title, Button, Select, Loading, ErrorBox } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import { api } from '../../lib/api';
import { C, fmt } from '../../lib/theme';

const MAP_H = 380;

export default function Markets() {
  const params = useLocalSearchParams();
  const { data, error, loading, reload, setData } = useApi('/markets');
  const [gov, setGov] = useState(null);
  const [view, setView] = useState('map');
  const [selectedId, setSelectedId] = useState(params.id || null);

  const markets = data?.markets || [];
  useEffect(() => { if (params.id) setSelectedId(params.id); }, [params.id]);
  useEffect(() => {
    if (!markets.length || gov !== null) return;
    const first = markets.find(m => m.id === params.id) || markets.find(m => m.is_followed) || markets[0];
    setGov(first.governorate);
    setSelectedId(id => id || first.id);
  }, [markets, gov, params.id]);

  const govOptions = useMemo(() => {
    const seen = new Map(markets.map(m => [m.governorate, m.governorate_ar]));
    return [{ value: '', label: 'كل الولايات' }, ...[...seen].map(([value, label]) => ({ value, label }))];
  }, [markets]);
  const shown = markets.filter(m => !gov || m.governorate === gov);
  const selected = markets.find(m => m.id === selectedId) || shown[0];

  async function toggleFollow(m) {
    const follow = !m.is_followed;
    setData(d => ({ ...d, markets: d.markets.map(x => (x.id === m.id ? { ...x, is_followed: follow } : x)) }));
    try { await api(`/markets/${m.id}/follow`, { method: follow ? 'POST' : 'DELETE' }); } catch { reload(); }
  }
  function contact(m) {
    if (m.contact_url) return Linking.openURL(m.contact_url);
    const msg = 'ما ثمّاش رابط تواصل منشور لهالسوق. تنجّمي تتّصلي بالإدارة في عين المكان.';
    Platform.OS === 'web' ? window.alert(msg) : Alert.alert('تواصل مع الإدارة', msg);
  }

  return (
    <Screen onRefresh={reload}>
      <Title sub="اختاري السوق، وخطّطي لوجهة صابتك.">أسواق قريبة منك</Title>
      <Row style={{ flexWrap: 'wrap' }}>
        <Select chip label="الولاية" value={gov ?? ''} onChange={setGov} options={govOptions} />
        <Chip label="الخريطة" icon={MapIcon} active={view === 'map'} onPress={() => setView('map')} />
        <Chip label="قائمة" icon={List} active={view === 'list'} onPress={() => setView('list')} />
      </Row>
      <ErrorBox error={error} onRetry={reload} />
      {!data ? (loading ? <Loading /> : null) : <>
        {view === 'map' ? (
          <MarketMap markets={shown} selectedId={selected?.id} onSelect={setSelectedId} height={MAP_H} />
        ) : (
          <View style={{ marginTop: 14 }}>
            {shown.map(m => (
              <Pressable key={m.id} onPress={() => { setSelectedId(m.id); setView('map'); }}>
                <Card style={{ marginBottom: 10, borderColor: m.id === selected?.id ? C.green : C.border }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <View><T w="bold">{m.name_ar}</T><T size={11} color={C.muted}>{m.location_ar}</T></View>
                    {m.price ? <T w="semibold">{fmt(m.price.price_avg)} د.ت</T> : null}
                  </Row>
                </Card>
              </Pressable>
            ))}
          </View>
        )}

        {selected ? (
          <Card style={{ marginTop: 16 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <T size={11} color={C.muted}>السوق المختار</T>
                <T w="bold" size={21}>{selected.name_ar}</T>
                <T size={12} color={C.muted}>{selected.location_ar}</T>
              </View>
              <Pressable onPress={() => toggleFollow(selected)} hitSlop={10}>
                <Heart size={24} color={selected.is_followed ? C.alertText : C.greenDark} fill={selected.is_followed ? C.alertText : 'transparent'} />
              </Pressable>
            </Row>
            <Row style={{ marginTop: 12, flexWrap: 'wrap' }}>
              {selected.hours.opens_at ? <Chip icon={Clock} label={`${selected.hours.opens_at} — ${selected.hours.closes_at}`} /> : null}
              <Chip label={selected.categories_ar} />
            </Row>
            {selected.hours.note_ar ? <T size={11} color={C.muted} style={{ marginTop: 8 }}>{selected.hours.note_ar}</T> : null}
            {selected.price ? (
              <Row style={{ backgroundColor: C.greenSoft, borderRadius: 14, padding: 14, marginTop: 12, justifyContent: 'space-between' }}>
                <T size={13}>متوسط {selected.price.crop_ar}</T>
                <T w="bold" size={18}>{fmt(selected.price.price_avg)} د.ت / كغ</T>
              </Row>
            ) : null}
            <Row gap={10} style={{ marginTop: 12 }}>
              <Button label="الاتجاهات" icon={Navigation} style={{ flex: 1 }} onPress={() => Linking.openURL(selected.directions_url)} />
              <Button label="تواصل مع الإدارة" icon={MessageCircle} variant="outline" style={{ flex: 1 }} onPress={() => contact(selected)} />
            </Row>
            <Button label="إضافة محصول للبيع +" variant="outline" style={{ marginTop: 10 }}
              onPress={() => router.push({ pathname: '/sell', params: { market_id: selected.id } })} />
          </Card>
        ) : null}
        <Note>المواقع تقريبية والتوقيت غير مؤكّد. القائمة من قرار 17 نوفمبر 1998 حول أسواق الجملة.</Note>
        <Note style={{ marginTop: 0 }}>زر التواصل توضيحي، دون أرقام هاتف منشورة.</Note>
        <Note style={{ marginTop: 0 }}>بيانات توضيحية للتجربة، وليست أسعارًا أو توقعات مباشرة.</Note>
      </>}
    </Screen>
  );
}
