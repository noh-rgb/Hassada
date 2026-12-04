// مقارنة الأسواق · وين تبيعي صابتك؟
import { useEffect, useState } from 'react';
import { View, Image } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MapPin, Leaf, ChevronDown } from 'lucide-react-native';
import Screen from '../../components/Screen';
import { T, Row, Card, Chip, Note, Title, Button, Select, Loading, ErrorBox } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import { api } from '../../lib/api';
import { C, fmt, dateAr, QUALITY_AR } from '../../lib/theme';
import { cropImage } from '../../lib/images';

export default function Compare() {
  const params = useLocalSearchParams();
  const [crops, setCrops] = useState([]);
  const [crop, setCrop] = useState(params.crop || null);
  const [quality, setQuality] = useState('medium');

  useEffect(() => {
    Promise.all([api('/meta'), api('/me')]).then(([meta, me]) => {
      setCrops(meta.crops);
      setCrop(c => c || me.favorite_crops[0]?.key || 'tomato');
    }).catch(() => setCrop(c => c || 'tomato'));
  }, []);
  useEffect(() => { if (params.crop) setCrop(params.crop); }, [params.crop]);

  const { data: d, error, loading, reload } = useApi(crop ? `/prices/markets?crop=${crop}&quality=${quality}` : null);
  const cropAr = crops.find(c => c.key === crop)?.name_ar || d?.crop_ar || '';
  const best = d?.markets[0];

  const picker = (
    <Card style={{ padding: 12 }}>
      <Row gap={12}>
        <Image source={cropImage(crop)} style={{ width: 58, height: 58, borderRadius: 12 }} />
        <View style={{ flex: 1 }}>
          <T size={11} color={C.muted}>المنتوج المختار</T>
          <T w="bold" size={18}>{cropAr} · جودة {QUALITY_AR[quality]}</T>
        </View>
        <ChevronDown size={20} color={C.greenDark} />
      </Row>
    </Card>
  );

  return (
    <Screen onRefresh={reload}>
      <Title sub="قارني نفس المنتوج بين أسواق الجملة.">وين تبيعي صابتك؟</Title>
      <Select value={crop} onChange={setCrop} label="المنتوج" options={crops.map(c => ({ value: c.key, label: c.name_ar }))}>{picker}</Select>
      <Row style={{ marginTop: 12 }}>
        <Chip label="اليوم" active />
        <Chip label={`${d?.market_count ?? 0} أسواق`} icon={MapPin} />
        <Select chip label="الجودة" value={quality} onChange={setQuality} options={Object.entries(QUALITY_AR).map(([value, label]) => ({ value, label: `جودة ${label}` }))} />
      </Row>

      <ErrorBox error={error} onRetry={reload} />
      {!d ? (loading ? <Loading /> : null) : !d.markets.length ? (
        <T color={C.muted} center style={{ marginTop: 30 }}>ما ثمّاش أسعار لهالمنتوج بهالجودة توّا.</T>
      ) : <>
        {d.insight ? (
          <Card soft style={{ marginTop: 16 }}>
            <Row><Leaf size={20} color={C.green} /><T w="bold" size={15}>{d.insight.title_ar}</T></Row>
            <T size={13} style={{ marginTop: 4 }}>{d.insight.body_ar}</T>
          </Card>
        ) : null}

        <Card style={{ marginTop: 16 }}>
          <T w="bold" size={19}>متوسط سعر الكيلوغرام</T>
          <T size={11} color={C.muted} style={{ marginBottom: 12 }}>{dateAr(d.price_date, { day: false })} · د.ت / كغ</T>
          {d.markets.map((m, i) => (
            <Row key={m.market_id} gap={10} style={{ marginBottom: 14 }}>
              <T w={i === 0 ? 'bold' : 'regular'} size={13} style={{ width: 74 }}>{m.market}</T>
              <View style={{ flex: 1, height: 22, borderRadius: 6, backgroundColor: '#F3F1EA', flexDirection: 'row-reverse' }}>
                <View style={{ width: `${Math.min(100, (m.price_avg / d.scale_max_tnd) * 100)}%`, borderRadius: 6, backgroundColor: i === 0 ? C.green : C.greenMid }} />
              </View>
              <T w="bold" size={13} color={i === 0 ? C.green : C.greenDark} style={{ width: 40 }} left>{fmt(m.price_avg)}</T>
            </Row>
          ))}
          <Row style={{ justifyContent: 'space-between', paddingHorizontal: 84 }}>
            <T size={10} color={C.muted}>0</T><T size={10} color={C.muted}>{d.scale_max_tnd} د.ت</T>
          </Row>
        </Card>

        <T w="bold" size={20} style={{ marginTop: 22 }}>التفاصيل في كل سوق</T>
        <Row style={{ justifyContent: 'space-between', marginVertical: 8 }}>
          <T size={11} color={C.muted}>السوق</T><T size={11} color={C.muted}>الأدنى — الأقصى · د.ت / كغ</T>
        </Row>
        {d.markets.map(m => (
          <Card key={m.market_id} style={{ marginBottom: 10, paddingVertical: 14 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T w="bold">{m.market}</T>
              <T w="semibold">{fmt(m.price_min)} — {fmt(m.price_max)}</T>
            </Row>
          </Card>
        ))}
        {best ? <Button variant="outline" icon={MapPin} label={`شوفي سوق ${best.market}`} style={{ marginTop: 8 }}
          onPress={() => router.push({ pathname: '/markets', params: { id: best.market_id } })} /> : null}
        <Note>{d.note_ar}</Note>
      </>}
    </Screen>
  );
}

