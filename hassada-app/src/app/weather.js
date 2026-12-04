// الطقس الفلاحي · طقس أرضك
import { useState } from 'react';
import { View, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { Droplets, Waves, Wind, TriangleAlert, Leaf } from 'lucide-react-native';
import Screen from '../components/Screen';
import { T, Row, Card, Chip, Title, Select, Note, Loading, ErrorBox } from '../components/ui';
import { WeatherIcon } from '../components/WeatherIcon';
import { useApi } from '../lib/useApi';
import { C } from '../lib/theme';

const GOVS = [['nabeul', 'نابل'], ['ben arous', 'بن عروس'], ['tunis', 'تونس'], ['ariana', 'أريانة'], ['manouba', 'منوبة'], ['zaghouan', 'زغوان'],
  ['bizerte', 'بنزرت'], ['beja', 'باجة'], ['jendouba', 'جندوبة'], ['kef', 'الكاف'], ['siliana', 'سليانة'], ['sousse', 'سوسة'], ['monastir', 'المنستير'],
  ['mahdia', 'المهدية'], ['sfax', 'صفاقس'], ['kairouan', 'القيروان'], ['kasserine', 'القصرين'], ['sidi bouzid', 'سيدي بوزيد'], ['gabes', 'قابس'],
  ['medenine', 'مدنين'], ['tataouine', 'تطاوين'], ['gafsa', 'قفصة'], ['tozeur', 'توزر'], ['kebili', 'قبلي']];

export default function Weather() {
  const [gov, setGov] = useState('');
  const { data, error, loading, reload } = useApi(`/weather${gov ? `?governorate=${encodeURIComponent(gov)}` : ''}`);
  const w = data?.weather;
  const maxRain = Math.max(1, ...(w?.rainfall.map(r => r.mm) || [1]));

  return (
    <Screen back onRefresh={reload}>
      <Row style={{ marginTop: 14 }}>
        {[['all', 'الكل'], ['unread', 'غير مقروءة'], ['tips', 'نصائح']].map(([k, l]) =>
          <Chip key={k} label={l} onPress={() => router.replace({ pathname: '/alerts', params: { filter: k } })} />)}
        <Chip label="الطقس" active />
      </Row>
      <Title sub="باش تخدمي على بيّنة، نهار بنهار.">طقس أرضك</Title>
      <Select chip label="الولاية" value={gov || w?.location.governorate} onChange={setGov} style={{ alignSelf: 'flex-end' }}
        placeholder={w ? [w.location.governorate_ar, w.location.delegation && `معتمدية ${w.location.delegation}`].filter(Boolean).join('، ') : 'الولاية'}
        options={GOVS.map(([value, label]) => ({ value, label }))} />

      {error ? (
        <ErrorBox error={error.code === 'weather_unavailable' ? { message: 'الطقس ما وصلش توّا. تثبّتي من الأنترنات في الخادم وعاودي.' } : error} onRetry={reload} />
      ) : !w ? (loading ? <Loading /> : null) : <>
        <View style={{ backgroundColor: C.green, borderRadius: 24, padding: 20, marginTop: 14 }}>
          <T size={12} color="#DDE6D5">{w.date_label_ar}</T>
          <Row style={{ justifyContent: 'space-between', marginVertical: 6 }}>
            <T w="bold" size={56} color={C.white}>{w.current.temperature_c}°</T>
            <WeatherIcon icon={w.current.icon} size={64} color="#F2D8A0" />
          </Row>
          <T w="semibold" size={16} color={C.white}>{w.current.condition_ar}</T>
          <T size={12} color="#DDE6D5">العظمى {w.today.max_c}° · الصغرى {w.today.min_c}°</T>
          <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.25)', marginVertical: 14 }} />
          <Row style={{ justifyContent: 'space-around' }}>
            {[[Wind, `${w.current.wind_kmh} كم/س`, 'الرياح'], [Waves, w.current.humidity_pct != null ? `${w.current.humidity_pct}٪` : '—', 'الرطوبة'],
              [Droplets, `${w.current.rain_chance_pct}٪`, 'احتمال المطر']].map(([I, v, l]) => (
              <View key={l} style={{ alignItems: 'center' }}>
                <I size={20} color={C.white} />
                <T w="bold" color={C.white} center>{v}</T>
                <T size={11} color="#DDE6D5" center>{l}</T>
              </View>
            ))}
          </Row>
        </View>

        {w.alerts.map(a => (
          <Card key={a.type} style={{ backgroundColor: C.alertBg, borderWidth: 0, marginTop: 14 }}>
            <Row><TriangleAlert size={20} color={C.alertText} /><T w="bold" color={C.alertText}>{a.title_ar}</T></Row>
            <T size={13}>{a.body_ar}</T>
          </Card>
        ))}

        <T w="bold" size={20} style={{ marginTop: 22, marginBottom: 10 }}>طقس الأيام الجاية</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row-reverse', gap: 8 }}>
          {w.days.map((d, i) => (
            <Card key={d.date} soft={i === 0} style={{ width: 66, alignItems: 'center', paddingHorizontal: 4, paddingVertical: 12 }}>
              <T w="bold" size={12} center>{d.label_ar}</T>
              <WeatherIcon icon={d.icon} size={24} />
              <T w="bold" size={17} center>{d.max_c}°</T>
              <T size={11} color={C.muted} center>{d.min_c}°</T>
            </Card>
          ))}
        </ScrollView>

        <Card style={{ marginTop: 16 }}>
          <T w="bold" size={19}>الأمطار المتوقعة</T>
          <T size={11} color={C.muted}>الكمية بالمليمتر · توقعات توضيحية</T>
          <Row style={{ height: 130, alignItems: 'flex-end', justifyContent: 'space-around', marginTop: 10 }}>
            {w.rainfall.map((r, i) => (
              <View key={i} style={{ alignItems: 'center', width: 50 }}>
                <T size={11} center>{Math.round(r.mm)}</T>
                <View style={{ width: 26, height: Math.max(5, (r.mm / maxRain) * 80), borderRadius: 4, backgroundColor: r.mm === maxRain && r.mm > 0 ? C.green : C.greenMid }} />
                <T size={10} color={C.muted} center>{r.label_ar}</T>
              </View>
            ))}
          </Row>
        </Card>

        <Card soft style={{ marginTop: 16 }}>
          <Row><Leaf size={20} color={C.green} /><T w="bold">{w.task.title_ar}</T></Row>
          <T size={13}>{w.task.body_ar}</T>
        </Card>
        <Note>{w.note_ar}</Note>
      </>}
    </Screen>
  );
}
