// الرئيسية
import { useEffect } from 'react';
import { View, Image, Pressable } from 'react-native';
import { router } from 'expo-router';
import { Sun, CloudSun, Sprout, TriangleAlert } from 'lucide-react-native';
import Screen from '../../components/Screen';
import { T, Row, Card, Change, Note, Section, Loading, ErrorBox } from '../../components/ui';
import { WeatherIcon } from '../../components/WeatherIcon';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../lib/auth';
import { C, fmt, dateAr } from '../../lib/theme';
import { IMG, cropImage } from '../../lib/images';

export default function Home() {
  const { data: h, error, loading, reload } = useApi('/home');
  const { setUnread } = useAuth();
  useEffect(() => { if (h) setUnread(h.shortcuts.alerts_unread); }, [h, setUnread]);

  return (
    <Screen onRefresh={reload} refreshing={loading && !!h}>
      <ErrorBox error={error} onRetry={reload} />
      {!h ? (loading ? <Loading /> : null) : <>
        <Row style={{ marginTop: 18 }} gap={6}>
          <T w="bold" size={28}>{h.greeting.title_ar}</T>
          <Sun size={26} color={C.orange} />
        </Row>
        <T size={13} color={C.muted} style={{ marginBottom: 14 }}>{h.greeting.subtitle_ar}</T>

        <Image source={IMG.hero} style={{ width: '100%', aspectRatio: 338 / 170, borderRadius: 22 }} resizeMode="cover" />

        {/* Weather */}
        <Pressable onPress={() => router.push('/weather')}>
          <Card soft style={{ marginTop: 14 }}>
            {h.weather ? (
              <Row style={{ justifyContent: 'space-between' }}>
                <Row gap={14} style={{ flex: 1 }}>
                  <T w="bold" size={38}>{h.weather.temperature_c}°</T>
                  <View style={{ flex: 1 }}>
                    <T w="bold" size={14}>{h.location.governorate_ar} · {h.weather.condition_ar}</T>
                    <T size={11} color={C.muted}>رياح {h.weather.wind_kmh} كم/س · أمطار {h.weather.rain_chance_pct}٪</T>
                    <T size={12}>{h.weather.short_advice_ar}</T>
                  </View>
                </Row>
                <View style={{ alignItems: 'center' }}>
                  <WeatherIcon icon={h.weather.icon} size={34} />
                  <T size={11} color={C.muted}>التفاصيل ←</T>
                </View>
              </Row>
            ) : <T color={C.muted}>{h.location.label_ar || 'الطقس'} · الطقس ما وصلش توّا ←</T>}
          </Card>
        </Pressable>
        {h.weather_alert ? (
          <Card style={{ backgroundColor: C.alertBg, borderWidth: 0, marginTop: 10 }}>
            <T w="bold" color={C.alertText}>{h.weather_alert.title_ar}</T>
            <T size={12}>{h.weather_alert.body_ar}</T>
          </Card>
        ) : null}

        {/* Shortcuts */}
        <Row gap={10} style={{ marginTop: 14 }}>
          <Shortcut icon={CloudSun} title="الطقس" sub="خطّطي لنهارك" onPress={() => router.push('/weather')} />
          <Shortcut icon={Sprout} title="نصائح" sub="لصابة أفضل" onPress={() => h.seasonal_tip && router.push(`/tip/${h.seasonal_tip.id}`)} />
          <Shortcut icon={TriangleAlert} title="التنبيهات" sub={h.shortcuts.alerts_unread ? `${h.shortcuts.alerts_unread} جديدة` : 'ما يفوتك شي'} onPress={() => router.push('/alerts')} />
        </Row>

        {/* Stats */}
        <Row gap={10} style={{ marginTop: 10, alignItems: 'stretch' }}>
          <Card style={{ flex: 0.8, padding: 12 }}>
            {h.stats.favorite_change ? <>
              <Change pct={h.stats.favorite_change.change_pct} size={22} />
              <T size={11} color={C.muted}>{h.stats.favorite_change.crop_ar} مقارنة بالأمس</T>
            </> : <T size={12} color={C.muted}>ما ثمّاش أسعار</T>}
          </Card>
          <Pressable style={{ flex: 1 }} onPress={() => router.push('/compare')}>
            <Card soft style={{ flex: 1, padding: 12 }}>
              <T w="bold" size={19} numberOfLines={1}>{h.stats.markets_to_compare} أسواق</T>
              <T size={11} color={C.muted}>للمقارنة قبل البيع</T>
            </Card>
          </Pressable>
          <Card style={{ flex: 1.2, padding: 12 }}>
            <T w="bold" size={18}>العربة الذكية</T>
            <T size={11} color={C.muted}>الوزن الحالي للمحصول</T>
            <T size={12} w="semibold">{h.stats.cart?.current_net_kg != null ? `${h.stats.cart.current_net_kg} كغ` : 'ما ثمّاش عربة'}</T>
          </Card>
        </Row>

        {/* Today's prices */}
        <Section right={<Pressable onPress={() => router.push('/prices')}><T w="semibold" size={13}>الكل ←</T></Pressable>}>أسعار اليوم</Section>
        <T size={11} color={C.muted} style={{ marginTop: -6, marginBottom: 10 }}>
          {dateAr(h.today_prices.price_date)} · {h.today_prices.market} · د.ت / كغ
        </T>
        <Card style={{ paddingVertical: 6 }}>
          {h.today_prices.items.map((p, i) => (
            <Row key={p.crop} gap={12} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: C.border }}>
              <Image source={cropImage(p.crop, p.image_url)} style={{ width: 58, height: 58, borderRadius: 12 }} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={17}>{p.crop_ar}</T>
                <T size={11} color={C.muted}>سوق {h.today_prices.market}</T>
              </View>
              <View style={{ alignItems: 'flex-start' }}>
                <T w="bold" size={18} left>{fmt(p.price_avg)}</T>
                <T size={10} color={C.muted} left>د.ت / كغ</T>
                <Change pct={p.change_pct} />
              </View>
            </Row>
          ))}
        </Card>

        {/* Seasonal tip */}
        {h.seasonal_tip ? (
          <Pressable onPress={() => router.push(`/tip/${h.seasonal_tip.id}`)}>
            <Card style={{ marginTop: 16 }}>
              <Row gap={12}>
                <Image source={IMG.oliveTip} style={{ width: 86, height: 86, borderRadius: 14 }} />
                <View style={{ flex: 1 }}>
                  <T w="semibold" size={11} color={C.alertText}>نصيحة الموسم</T>
                  <T w="bold" size={17}>{h.seasonal_tip.card_title_ar}</T>
                  <T size={12} color={C.muted}>{h.seasonal_tip.card_body_ar}</T>
                  <T w="semibold" size={12}>اقراي النصيحة ←</T>
                </View>
              </Row>
            </Card>
          </Pressable>
        ) : null}
        <Note>{h.note_ar}</Note>
      </>}
    </Screen>
  );
}

function Shortcut({ icon: Icon, title, sub, onPress }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1 }}>
      <Card style={{ alignItems: 'center', padding: 12 }}>
        <Icon size={22} color={C.greenDark} />
        <T w="bold" size={14} center>{title}</T>
        <T size={10} color={C.muted} center>{sub}</T>
      </Card>
    </Pressable>
  );
}
