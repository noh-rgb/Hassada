// المخزون: available stock and sold products
import { useState } from 'react';
import { View, Image } from 'react-native';
import { router } from 'expo-router';
import Screen from '../../components/Screen';
import { T, Row, Card, Chip, Change, Title, Button, Loading, ErrorBox, Note } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import { C, fmt, fmtKg, dateAr, QUALITY_AR } from '../../lib/theme';
import { cropImage } from '../../lib/images';

export default function Inventory() {
  const [status, setStatus] = useState('available');
  const { data, error, loading, reload } = useApi(`/inventory?status=${status}`);
  const items = data?.status === status ? data.items : null;

  return (
    <Screen onRefresh={reload}>
      <Title sub="تابعي مخزونك، ونظّمي محاصيلك، وكوني دائمًا على اطلاع بما هو متوفر وما تم بيعه">المخزون</Title>
      <Row>
        <Chip label="المتوفر في المخزون" active={status === 'available'} onPress={() => setStatus('available')} />
        <Chip label="المنتجات المباعة" active={status === 'sold'} onPress={() => setStatus('sold')} />
      </Row>
      <ErrorBox error={error} onRetry={reload} />
      {!items ? (loading ? <Loading /> : null) : status === 'available' ? <>
        {items.map(s => (
          <Card key={s.crop} style={{ marginTop: 14 }}>
            <Row gap={12}>
              <Image source={cropImage(s.crop, s.image_url)} style={{ width: 64, height: 64, borderRadius: 12 }} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={18}>{s.crop_ar || s.crop}</T>
                {s.market_price ? <T size={11} color={C.muted}>سوق {s.market_price.market}</T> : null}
                <T size={12} w="semibold">متوفّر: {fmtKg(s.available_kg)} · {QUALITY_AR[s.quality] || ''}</T>
                {s.for_sale_kg > 0 ? <T size={11} color={C.muted}>معروض للبيع: {fmtKg(s.for_sale_kg)}</T> : null}
              </View>
              {s.market_price ? (
                <View style={{ alignItems: 'flex-start' }}>
                  <T w="bold" size={18} left>{fmt(s.market_price.price_avg)}</T>
                  <T size={10} color={C.muted} left>د.ت / كغ</T>
                  <Change pct={s.market_price.change_pct} />
                </View>
              ) : null}
            </Row>
            <Button variant="outline" label="إضافة محصول للبيع +" style={{ marginTop: 12 }}
              onPress={() => router.push({ pathname: '/sell', params: { crop: s.crop } })} />
          </Card>
        ))}
        {!items.length ? <T color={C.muted} center style={{ marginTop: 24 }}>المخزون فارغ. زيدي أول محصول.</T> : null}
      </> : <>
        {data.totals ? (
          <Card soft style={{ marginTop: 14 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T w="semibold">مجموع المبيعات</T>
              <T w="bold" size={18}>{fmt(data.totals.total_tnd, 3)} د.ت · {fmtKg(data.totals.total_kg)}</T>
            </Row>
          </Card>
        ) : null}
        {items.map(t => (
          <Card key={t.transaction_id} style={{ marginTop: 12 }}>
            <Row gap={12}>
              <Image source={cropImage(t.crop, t.image_url)} style={{ width: 52, height: 52, borderRadius: 12 }} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={16}>{t.crop_ar}</T>
                <T size={11} color={C.muted}>{t.buyer_name} · {dateAr(t.confirmed_at, { year: false })}</T>
              </View>
              <View style={{ alignItems: 'flex-start' }}>
                <T w="bold" left>{fmt(t.total_tnd, 3)} د.ت</T>
                <T size={11} color={C.muted} left>{fmtKg(t.quantity_kg)} × {fmt(t.price_tnd)}</T>
              </View>
            </Row>
          </Card>
        ))}
        {!items.length ? <T color={C.muted} center style={{ marginTop: 24 }}>ما بعتي حتّى شي للتوّا.</T> : null}
      </>}
      <Button label="إضافة محصول جديد +" style={{ marginTop: 18 }} onPress={() => router.push('/add-harvest')} />
      <Note>بيانات توضيحية للتجربة، وليست أسعارًا أو توقعات مباشرة.</Note>
    </Screen>
  );
}
