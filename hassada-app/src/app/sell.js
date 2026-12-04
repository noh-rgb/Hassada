// أضيفي محصولكِ للبيع: list part of the stock for sale at a chosen market.
import { useEffect, useState } from 'react';
import { View, Pressable } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Leaf, Clock, Heart } from 'lucide-react-native';
import Screen from '../components/Screen';
import { T, Row, Card, Chip, Button, Select, FormRow, ErrorBox, Note, Loading } from '../components/ui';
import { NumberPill } from '../components/Stepper';
import { api, errorAr } from '../lib/api';
import { C, fmt, fmtKg, QUALITY_AR } from '../lib/theme';

export default function Sell() {
  const params = useLocalSearchParams();
  const [markets, setMarkets] = useState(null);
  const [stock, setStock] = useState([]);
  const [marketId, setMarketId] = useState(params.market_id || null);
  const [crop, setCrop] = useState(params.crop || null);
  const [kg, setKg] = useState('');
  const [price, setPrice] = useState('');
  const [quality, setQuality] = useState('excellent');
  const [check, setCheck] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    Promise.all([api('/markets'), api('/inventory')]).then(([mk, inv]) => {
      setMarkets(mk.markets); setStock(inv.items);
      setMarketId(id => id || mk.markets.find(m => m.is_followed)?.id || mk.markets[0]?.id);
      setCrop(c => c || inv.items[0]?.crop || null);
      const s = inv.items.find(i => i.crop === (params.crop || inv.items[0]?.crop));
      if (s) { setQuality(s.quality); if (s.market_price) setPrice(String(s.market_price.price_avg)); }
    }).catch(setError);
  }, [params.crop]);

  // "Is this a good price?" under the suggested price
  useEffect(() => {
    if (!crop || !(Number(price) > 0)) return setCheck(null);
    const t = setTimeout(() => api(`/prices/compare?crop=${crop}&price=${Number(price)}&quality=${quality === 'excellent' ? 'medium' : quality}`)
      .then(r => setCheck(r.comparison)).catch(() => setCheck(null)), 400);
    return () => clearTimeout(t);
  }, [crop, price, quality]);

  const market = markets?.find(m => m.id === marketId);
  const item = stock.find(s => s.crop === crop);

  async function submit() {
    setBusy(true); setError(null);
    try {
      await api('/listings', { method: 'POST', body: { crop, quantity_kg: Number(kg), asking_price_tnd: Number(price) || undefined, quality, market_id: marketId } });
      setDone(true);
    } catch (e) { setError({ message: errorAr(e) }); }
    setBusy(false);
  }

  if (done) return (
    <Screen back assistant={false}>
      <Card soft style={{ marginTop: 30, alignItems: 'center' }}>
        <T w="bold" size={22} center>تمّ! محصولك معروض للبيع</T>
        <T center color={C.muted}>{fmtKg(Number(kg))} في {market?.name_ar}. توصلك تنبيهة كي يجيك عرض من مشتري.</T>
      </Card>
      <Button label="رجوع للمخزون" style={{ marginTop: 16 }} onPress={() => router.replace('/inventory')} />
    </Screen>
  );

  return (
    <Screen back>
      <Row style={{ marginTop: 18 }}><T w="bold" size={26}>أضيفي محصولكِ للبيع</T><Leaf size={22} color={C.green} /></Row>
      <T size={11} color={C.muted} style={{ marginBottom: 14 }}>زر التواصل توضيحي، دون أرقام هاتف منشورة.</T>
      {!markets ? <Loading /> : (
        <Card>
          <Select value={marketId} onChange={setMarketId} label="السوق" options={markets.map(m => ({ value: m.id, label: m.name_ar }))}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <T size={11} color={C.muted}>السوق المختار · بدّلي ←</T>
                <T w="bold" size={20}>{market?.name_ar}</T>
                <T size={12} color={C.muted}>{market?.location_ar}</T>
              </View>
              <Heart size={22} color={market?.is_followed ? C.alertText : C.greenDark} fill={market?.is_followed ? C.alertText : 'transparent'} />
            </Row>
          </Select>
          <Row style={{ marginVertical: 10 }}>
            {market?.hours.opens_at ? <Chip icon={Clock} label={`${market.hours.opens_at} — ${market.hours.closes_at}`} /> : null}
            {market ? <Chip label={market.categories_ar} /> : null}
          </Row>
          {market?.hours.note_ar ? <T size={11} color={C.muted} style={{ marginBottom: 12 }}>{market.hours.note_ar}</T> : null}

          <FormRow label="اسم المحصول">
            <Select value={crop} onChange={setCrop} label="من مخزونك" placeholder="المخزون فارغ" style={{ minWidth: 126 }}
              options={stock.map(s => ({ value: s.crop, label: s.crop_ar || s.crop }))} />
          </FormRow>
          <FormRow label="الكمية">
            <NumberPill value={kg} onChange={setKg} unit="كغ" />
            {item ? <T size={10} color={C.muted} left style={{ marginTop: 4 }}>متوفّر: {fmtKg(item.available_kg)}</T> : null}
          </FormRow>
          <FormRow label="السعر المقترح">
            <NumberPill value={price} onChange={setPrice} unit="د.ت / كغ" decimals />
            {check && check.verdict !== 'no_data' ? (
              <T size={10} left style={{ marginTop: 4, maxWidth: 160 }} color={check.verdict === 'below_market' ? C.down : C.green}>
                {check.message_ar} ({fmt(check.market_avg_tnd)})
              </T>
            ) : null}
          </FormRow>
          <FormRow label="جودة المحصول">
            <Select value={quality} onChange={setQuality} label="الجودة" style={{ minWidth: 126 }} options={Object.entries(QUALITY_AR).map(([value, label]) => ({ value, label }))} />
          </FormRow>
          <ErrorBox error={error} />
          <Button label="إضافة محصول للبيع +" onPress={submit} loading={busy} disabled={!crop || !(Number(kg) > 0)} />
          {!stock.length ? (
            <Pressable onPress={() => router.push('/add-harvest')} style={{ marginTop: 12 }}>
              <T w="semibold" center>زيدي محصول للمخزون قبل ←</T>
            </Pressable>
          ) : null}
        </Card>
      )}
      <Note>بيانات توضيحية للتجربة، وليست أسعارًا أو توقعات مباشرة.</Note>
    </Screen>
  );
}
