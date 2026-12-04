// حسابي: profile, land, favourite products, followed markets, alert settings, sign out.
import { useEffect, useState } from 'react';
import { View, Image, Pressable, Modal, ScrollView, Linking } from 'react-native';
import { MapPin, Sprout, Pencil, MessageCircle, ChevronLeft, X, Check, LandPlot } from 'lucide-react-native';
import Screen from '../../components/Screen';
import { T, Row, Card, Chip, Title, Toggle, Button, Loading, ErrorBox, Section } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { C, monthYearAr } from '../../lib/theme';
import { IMG } from '../../lib/images';

const toggle = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

export default function Account() {
  const { data: p, error, loading, reload, setData } = useApi('/me');
  const { signOut } = useAuth();
  const [editing, setEditing] = useState(null); // 'crops' | 'markets'

  async function patch(body) {
    try { setData(await api('/me', { method: 'PATCH', body })); } catch { reload(); }
  }

  return (
    <Screen onRefresh={reload}>
      <Title sub="أرضك، اختياراتك، وكل ما يهمّك.">حسابي</Title>
      <ErrorBox error={error} onRetry={reload} />
      {!p ? (loading ? <Loading /> : null) : <>
        <Card>
          <Row gap={14}>
            <Image source={IMG.avatar} style={{ width: 74, height: 74, borderRadius: 16 }} />
            <View style={{ flex: 1 }}>
              <T w="bold" size={22}>{p.user.name}</T>
              <T size={12} color={C.muted}>{p.subtitle_ar}</T>
              <T size={11}>مع حصادة منذ {monthYearAr(p.member_since)}</T>
            </View>
          </Row>
          <Button variant="outline" icon={Pencil} label="تعديل معلوماتي وتفضيلاتي" style={{ marginTop: 14 }} onPress={() => setEditing('crops')} />
        </Card>

        <Section>على أرضي</Section>
        <Card>
          {[[MapPin, 'الولاية والمعتمدية', [p.land.governorate_ar, p.land.delegation].filter(Boolean).join(' · ') || '—'],
            [Sprout, 'النشاط الفلاحي', p.land.activities.map(a => a.name_ar).join(' و') || '—'],
            [LandPlot, 'مساحة الاستغلال', p.land.farm_area_ha != null ? `${p.land.farm_area_ha} هكتار` : '—']].map(([I, l, v]) => (
            <Row key={l} style={{ paddingVertical: 6 }}>
              <I size={20} color={C.greenDark} />
              <T size={12} color={C.muted} style={{ width: 110 }}>{l}</T>
              <T w="bold" style={{ flex: 1 }}>{v}</T>
            </Row>
          ))}
        </Card>

        <Card style={{ marginTop: 16 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T w="bold" size={19}>منتوجاتي المفضّلة</T>
            <Pressable onPress={() => setEditing('crops')}><T w="semibold" size={13}>تعديل</T></Pressable>
          </Row>
          <Row style={{ flexWrap: 'wrap', marginTop: 10 }}>{p.favorite_crops.map(c => <Chip key={c.key} label={c.name_ar} />)}</Row>
          <T size={11} color={C.muted} style={{ marginTop: 8 }}>أسعارها تلقاها بسهولة في الرئيسية.</T>
        </Card>

        <Card style={{ marginTop: 16 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T w="bold" size={19}>الأسواق اللي نتابعها</T>
            <Pressable onPress={() => setEditing('markets')}><T w="semibold" size={13}>تعديل</T></Pressable>
          </Row>
          <Row style={{ flexWrap: 'wrap', marginTop: 10 }}>
            {p.followed_markets.map((m, i) => <Chip key={m.id} label={m.short_name_ar} icon={MapPin} active={i === 0} />)}
          </Row>
        </Card>

        <Card style={{ marginTop: 16 }}>
          <T w="bold" size={19}>التنبيهات اللي تهمّني</T>
          {[['notify_prices', 'prices', 'تغيّرات أسعار منتوجاتي', 'وقت يتبدّل متوسط السعر'],
            ['notify_weather', 'weather_and_seasons', 'الطقس والمواسم', 'أمطار، رياح ومواعيد فلاحية']].map(([key, k, title, sub]) => (
            <Row key={key} style={{ justifyContent: 'space-between', marginTop: 14 }}>
              <View><T w="bold">{title}</T><T size={11} color={C.muted}>{sub}</T></View>
              <Toggle value={p.alerts[k]} onChange={v => { setData({ ...p, alerts: { ...p.alerts, [k]: v } }); patch({ [key]: v }); }} />
            </Row>
          ))}
        </Card>

        <Pressable onPress={() => Linking.openURL('mailto:contact@hassada.tn')} style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 20 }}>
          <Row><MessageCircle size={20} color={C.greenDark} /><T w="semibold">تحتاجي مساعدة؟ احكي معانا</T></Row>
          <ChevronLeft size={20} color={C.greenDark} />
        </Pressable>
        <Pressable onPress={signOut}><T w="semibold" color={C.alertText} center>تسجيل الخروج</T></Pressable>

        <EditPreferences open={!!editing} tab={editing} onClose={() => setEditing(null)} profile={p} onSave={async body => { await patch(body); setEditing(null); }} />
      </>}
    </Screen>
  );
}

function EditPreferences({ open, tab, onClose, profile, onSave }) {
  const [meta, setMeta] = useState(null);
  const [markets, setMarkets] = useState([]);
  const [crops, setCrops] = useState([]);
  const [mks, setMks] = useState([]);
  const [area, setArea] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCrops(profile.favorite_crops.map(c => c.key));
    setMks(profile.followed_markets.map(m => m.id));
    setArea(profile.land.farm_area_ha != null ? String(profile.land.farm_area_ha) : '');
    Promise.all([api('/meta'), api('/markets')]).then(([m, mk]) => { setMeta(m); setMarkets(mk.markets); }).catch(() => {});
  }, [open, profile]);

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 50 }}>
        <Row style={{ justifyContent: 'space-between', paddingHorizontal: 20 }}>
          <T w="bold" size={20}>{tab === 'markets' ? 'الأسواق اللي نتابعها' : 'تفضيلاتي'}</T>
          <Pressable onPress={onClose} hitSlop={10}><X size={24} color={C.greenDark} /></Pressable>
        </Row>
        <ScrollView contentContainerStyle={{ padding: 20 }}>
          {!meta ? <Loading /> : <>
            {tab !== 'markets' ? <>
              <T w="semibold" style={{ marginBottom: 8 }}>المنتوجات اللي تهمّك</T>
              <Row style={{ flexWrap: 'wrap' }}>{meta.crops.map(c => <Chip key={c.key} label={c.name_ar} active={crops.includes(c.key)} onPress={() => setCrops(toggle(crops, c.key))} />)}</Row>
            </> : null}
            <T w="semibold" style={{ marginTop: 20, marginBottom: 4 }}>الأسواق (الأول هو سوقك الرئيسي)</T>
            <Row style={{ flexWrap: 'wrap', marginTop: 4 }}>
              {markets.filter(m => mks.includes(m.id) || m.governorate === profile.land.governorate || m.interest === 'national').map(m => <Chip key={m.id} label={`${mks.indexOf(m.id) >= 0 ? `${mks.indexOf(m.id) + 1}. ` : ''}${m.short_name_ar}`}
                icon={mks.includes(m.id) ? Check : MapPin} active={mks.includes(m.id)} onPress={() => setMks(toggle(mks, m.id))} />)}
            </Row>
          </>}
          <Button label="حفظ" style={{ marginTop: 28 }} loading={busy} onPress={async () => {
            setBusy(true);
            await onSave(tab === 'markets' ? { followed_market_ids: mks } : { favorite_crops: crops, followed_market_ids: mks });
            setBusy(false);
          }} />
        </ScrollView>
      </View>
    </Modal>
  );
}
