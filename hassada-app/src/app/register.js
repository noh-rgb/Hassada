// التسجيل والتفضيلات: account, land and preferences in one step.
import { useEffect, useState } from 'react';
import { View, Image, Pressable } from 'react-native';
import { router } from 'expo-router';
import { User, Phone, Eye, EyeOff, ArrowLeft, Sprout, Check, MapPin } from 'lucide-react-native';
import Screen from '../components/Screen';
import { T, Row, Title, Field, Button, Chip, Select, ErrorBox, Note, Loading } from '../components/ui';
import { useAuth } from '../lib/auth';
import { api, errorAr } from '../lib/api';
import { IMG } from '../lib/images';
import { C } from '../lib/theme';

const toggle = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

export default function Register() {
  const { register } = useAuth();
  const [meta, setMeta] = useState(null);
  const [markets, setMarkets] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [f, setF] = useState({ name: '', phone: '', password: '', governorate: 'nabeul', delegation: '', activities: [], favorite_crops: [], followed_market_ids: [], accept: false });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k, v) => setF(s => ({ ...s, [k]: v }));

  useEffect(() => {
    Promise.all([api('/meta'), api('/markets')])
      .then(([m, mk]) => { setMeta(m); setMarkets(mk.markets); })
      .catch(setLoadError);
  }, []);

  async function submit() {
    setBusy(true); setError(null);
    try {
      await register({
        name: f.name, phone: f.phone, password: f.password, governorate: f.governorate, delegation: f.delegation || undefined,
        activities: f.activities, favorite_crops: f.favorite_crops, followed_market_ids: f.followed_market_ids, accept_terms: f.accept,
      });
    } catch (e) { setError({ message: errorAr(e) }); }
    setBusy(false);
  }

  const gov = meta?.governorates.find(g => g.key === f.governorate);
  const pwOk = f.password.length >= 8 && /\d/.test(f.password) && /[^\d\s]/.test(f.password);
  // markets of her governorate first
  // markets of her governorate (plus any she already picked); if her governorate has none, the national ones
  const local = markets.filter(m => m.governorate === f.governorate);
  const sortedMarkets = (local.length ? local : markets.filter(m => m.interest === 'national'))
    .concat(markets.filter(m => f.followed_market_ids.includes(m.id) && m.governorate !== f.governorate));

  return (
    <Screen back assistant={false}>
      <Title sub="من فلّاحة لفلّاحة، نكبّروا الخير مع بعضنا.">مرحبا بيك في حصادة</Title>
      <Image source={IMG.register} style={{ width: '100%', height: 150, borderRadius: 22 }} resizeMode="cover" />
      <Row style={{ marginVertical: 16 }}><Sprout size={18} color={C.green} /><T size={12} color={C.muted}>حسابك وتفضيلاتك في خطوة واحدة</T></Row>
      <ErrorBox error={loadError} />

      <Field label="الاسم واللقب" icon={User} value={f.name} onChangeText={v => set('name', v)} placeholder="فاطمة بن سالم" />
      <Field label="رقم الهاتف" icon={Phone} value={f.phone} onChangeText={v => set('phone', v)} placeholder="أدخلي رقم هاتفك التونسي" keyboardType="phone-pad" />
      <Field label="كلمة العبور" value={f.password} onChangeText={v => set('password', v)} placeholder="اختاري كلمة عبور آمنة" secureTextEntry={!show} style={{ marginBottom: 4 }}
        right={<Pressable onPress={() => setShow(!show)} hitSlop={8}>{show ? <Eye size={20} color={C.greenDark} /> : <EyeOff size={20} color={C.greenDark} />}</Pressable>} />
      <T size={11} color={f.password && !pwOk ? C.down : C.muted}>{meta?.password_rule_ar || 'استعملي 8 أحرف على الأقل، مع أرقام.'}</T>

      <T w="bold" size={22} style={{ marginTop: 22, marginBottom: 12 }}>خلّينا نتعرّفوا على أرضك</T>
      {!meta ? <Loading /> : <>
        <Row gap={10} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <T w="semibold" size={13} style={{ marginBottom: 6 }}>الولاية</T>
            <Select label="الولاية" value={f.governorate} onChange={v => setF(s => ({ ...s, governorate: v, delegation: '' }))}
              options={meta.governorates.map(g => ({ value: g.key, label: g.name_ar }))} />
          </View>
          <View style={{ flex: 1 }}>
            <T w="semibold" size={13} style={{ marginBottom: 6 }}>المعتمدية</T>
            {gov?.delegations.length ? (
              <Select label="المعتمدية" value={f.delegation} onChange={v => set('delegation', v)} placeholder="اختاري"
                options={gov.delegations.map(d => ({ value: d, label: d }))} />
            ) : <Field value={f.delegation} onChangeText={v => set('delegation', v)} placeholder="اكتبي المعتمدية" style={{ marginBottom: 0 }} />}
          </View>
        </Row>

        <T w="semibold" size={13} style={{ marginTop: 18, marginBottom: 8 }}>شنوّة نشاطك الفلاحي؟</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {meta.activities.map(a => <Chip key={a.key} label={a.name_ar} active={f.activities.includes(a.key)} onPress={() => set('activities', toggle(f.activities, a.key))} />)}
        </Row>

        <T w="semibold" size={13} style={{ marginTop: 18, marginBottom: 8 }}>اختاري المنتوجات اللي تهمّك</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {meta.crops.map(c => <Chip key={c.key} label={c.name_ar} active={f.favorite_crops.includes(c.key)} onPress={() => set('favorite_crops', toggle(f.favorite_crops, c.key))} />)}
        </Row>

        <T w="semibold" size={13} style={{ marginTop: 18, marginBottom: 8 }}>الأسواق اللي تحبّي تتابعيها</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {sortedMarkets.map(m => <Chip key={m.id} label={m.short_name_ar} icon={f.followed_market_ids.includes(m.id) ? Check : MapPin}
            active={f.followed_market_ids.includes(m.id)} onPress={() => set('followed_market_ids', toggle(f.followed_market_ids, m.id))} />)}
        </Row>
      </>}

      <Pressable onPress={() => set('accept', !f.accept)} style={{ flexDirection: 'row-reverse', gap: 10, marginTop: 22, alignItems: 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: C.green, backgroundColor: f.accept ? C.green : C.card, alignItems: 'center', justifyContent: 'center' }}>
          {f.accept ? <Check size={15} color={C.white} /> : null}
        </View>
        <T size={12} style={{ flex: 1 }}>نوافق على شروط الاستعمال وسياسة الخصوصية. ننجّم نبدّل تفضيلاتي في أي وقت.</T>
      </Pressable>

      <ErrorBox error={error} />
      <Button label="نعمل حسابي ونبدأ" icon={ArrowLeft} onPress={submit} loading={busy}
        disabled={!f.name || !f.phone || !pwOk || !f.accept} style={{ marginTop: 18 }} />
      <Pressable onPress={() => router.replace('/login')} style={{ marginTop: 16 }}>
        <T w="semibold" center>عندك حساب؟ ادخلي من هنا</T>
      </Pressable>
      <Note>معلوماتك تبقى خاصة، ونستعملوها باش نقرّبولك المعلومة.</Note>
    </Screen>
  );
}
