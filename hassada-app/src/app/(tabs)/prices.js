// أسعار السوق
import { useEffect, useMemo, useState } from 'react';
import { View, Image, TextInput } from 'react-native';
import { Search } from 'lucide-react-native';
import Screen from '../../components/Screen';
import { T, Row, Card, Chip, Change, Note, Title, Select, Loading, ErrorBox } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import { api } from '../../lib/api';
import { C, F, fmt, dateAr } from '../../lib/theme';
import { cropImage } from '../../lib/images';

const ORDER = ['tomato', 'potato', 'pepper', 'pomegranate', 'dates', 'olive'];
const rank = c => (ORDER.indexOf(c) < 0 ? 99 : ORDER.indexOf(c));
const TABS = [['', 'الكل'], ['vegetables', 'خضرة'], ['fruits', 'غلال'], ['olives', 'زيتون']];

export default function Prices() {
  const [markets, setMarkets] = useState([]);
  const [crops, setCrops] = useState([]);
  const [f, setF] = useState(null); // filters, set once we know her main market
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    Promise.all([api('/me'), api('/markets'), api('/meta')]).then(([me, mk, meta]) => {
      setMarkets(mk.markets); setCrops(meta.crops);
      const main = mk.markets.find(m => m.id === me.followed_markets[0]?.id);
      setF({ market_id: main?.id || '', governorate: main?.governorate || '', category: '', crop: '' });
    }).catch(() => setF({ market_id: '', governorate: '', category: '', crop: '' }));
  }, []);
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 350); return () => clearTimeout(t); }, [q]);

  const path = f ? '/prices?' + new URLSearchParams(Object.entries({ ...f, q: debounced }).filter(([, v]) => v)).toString() : null;
  const { data, error, loading, reload } = useApi(path);
  const set = (k, v) => setF(s => ({ ...s, [k]: v, ...(k === 'governorate' ? { market_id: '' } : {}) }));

  const govOptions = useMemo(() => {
    const seen = new Map(markets.map(m => [m.governorate, m.governorate_ar]));
    return [{ value: '', label: 'كل الولايات' }, ...[...seen].map(([value, label]) => ({ value, label }))];
  }, [markets]);
  const marketOptions = [{ value: '', label: 'كل الأسواق' },
    ...markets.filter(m => !f?.governorate || m.governorate === f.governorate).map(m => ({ value: m.id, label: m.short_name_ar }))];

  return (
    <Screen onRefresh={reload}>
      <Title sub="اعرفي سعر صابتك قبل ما تمشي للسوق.">أسعار السوق</Title>
      <Row style={{ backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, height: 52, paddingHorizontal: 14 }}>
        <Search size={20} color={C.greenDark} />
        <TextInput value={q} onChangeText={setQ} placeholder="لوّجي على منتوج..." placeholderTextColor={C.muted}
          style={{ flex: 1, fontFamily: F.medium, fontSize: 15, textAlign: 'right', color: C.greenDark, height: '100%' }} />
      </Row>
      {f ? <>
        <Row style={{ flexWrap: 'wrap', marginTop: 14 }}>
          <Select chip label="المنتوج" placeholder="المنتوج" value={f.crop} onChange={v => set('crop', v)}
            options={[{ value: '', label: 'كل المنتوجات' }, ...crops.map(c => ({ value: c.key, label: c.name_ar }))]} />
          <Select chip label="الولاية" value={f.governorate} onChange={v => set('governorate', v)} options={govOptions} />
          <Select chip label="السوق" value={f.market_id} onChange={v => set('market_id', v)} options={marketOptions} />
        </Row>
        <Row style={{ marginTop: 10 }}>
          {TABS.map(([k, label]) => <Chip key={k} label={label} active={f.category === k} onPress={() => set('category', k)} />)}
        </Row>
      </> : null}

      <ErrorBox error={error} onRetry={reload} />
      {!data ? (loading ? <Loading /> : null) : <>
        <Row style={{ justifyContent: 'space-between', marginTop: 16, marginBottom: 10 }}>
          <T w="bold" size={14}>{data.count} منتوجات · سعر الكيلوغرام</T>
          <T size={11} color={C.muted}>{dateAr(data.price_date, { day: false })}</T>
        </Row>
        {[...data.prices].sort((a, b) => rank(a.crop) - rank(b.crop) || a.market.localeCompare(b.market)).map(p => (
          <Card key={`${p.market_id}-${p.crop}`} style={{ marginBottom: 12 }}>
            <Row gap={12}>
              <Image source={cropImage(p.crop, p.image_url)} style={{ width: 52, height: 52, borderRadius: 12 }} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={17}>{p.crop_ar}</T>
                <T size={11} color={C.muted}>سوق {p.market}</T>
              </View>
              <View style={{ alignItems: 'flex-start' }}>
                <T w="bold" size={18} left>{fmt(p.price_avg)}</T>
                <T size={10} color={C.muted} left>د.ت / كغ</T>
                <Change pct={p.change_pct} />
              </View>
            </Row>
            <Row style={{ borderTopWidth: 1, borderColor: C.border, marginTop: 10, paddingTop: 10, justifyContent: 'space-between' }}>
              {[['الأدنى', p.price_min], ['المتوسط', p.price_avg], ['الأقصى', p.price_max]].map(([l, v]) => (
                <View key={l} style={{ alignItems: 'center', flex: 1 }}>
                  <T size={11} color={C.muted} center>{l}</T>
                  <T w="semibold" size={13} center>{fmt(v)} د.ت</T>
                </View>
              ))}
            </Row>
          </Card>
        ))}
        {data.count === 0 ? <T color={C.muted} center style={{ marginTop: 20 }}>ما لقيناش أسعار بهالاختيارات.</T> : null}
        <Note>{data.note_ar}</Note>
        <Note style={{ marginTop: 0 }}>بيانات توضيحية للتجربة، وليست أسعارًا أو توقعات مباشرة.</Note>
      </>}
    </Screen>
  );
}
