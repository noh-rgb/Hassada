// إضافة محصول جديد: a harvest typed in by hand (cart weighings arrive from the cart).
import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { router } from 'expo-router';
import { Leaf, Clock } from 'lucide-react-native';
import Screen from '../components/Screen';
import { T, Row, Card, Chip, Button, Select, FormRow, ErrorBox, Note } from '../components/ui';
import { NumberPill, DatePill } from '../components/Stepper';
import { api, errorAr } from '../lib/api';
import { C, QUALITY_AR } from '../lib/theme';
import { IMG, cropImage } from '../lib/images';

const newId = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
});

export default function AddHarvest() {
  const [crops, setCrops] = useState([]);
  const [crop, setCrop] = useState('potato');
  const [kg, setKg] = useState('');
  const [date, setDate] = useState(new Date());
  const [quality, setQuality] = useState('excellent');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { api('/meta').then(m => setCrops(m.crops)).catch(setError); }, []);

  async function save() {
    setBusy(true); setError(null);
    try {
      const recorded = new Date(date); recorded.setHours(8, 0, 0, 0);
      await api('/batches', { method: 'POST', body: {
        id: newId(), crop, gross_kg: Number(kg), source: 'manual', quality, recorded_at: (recorded > new Date() ? new Date() : recorded).toISOString(),
      } });
      router.replace('/inventory');
    } catch (e) { setError({ message: errorAr(e) }); }
    setBusy(false);
  }

  return (
    <Screen back>
      <Row style={{ marginTop: 18, marginBottom: 14 }}><T w="bold" size={26}>أضيفي محصولكِ</T><Leaf size={22} color={C.green} /></Row>
      <Card>
        <Row style={{ marginBottom: 12 }}>
          <Chip icon={Clock} label="04:00 — 12:00" />
          <Chip label="خضر وغلال" />
        </Row>
        <Image source={crop === 'potato' ? IMG.potatoBanner : cropImage(crop)} style={{ width: '100%', height: 92, borderRadius: 14, marginBottom: 12 }} resizeMode="cover" />
        <FormRow label="اسم المحصول">
          <Select value={crop} onChange={setCrop} label="المحصول" style={{ minWidth: 126 }} options={crops.map(c => ({ value: c.key, label: c.name_ar }))} />
        </FormRow>
        <FormRow label="الكمية"><NumberPill value={kg} onChange={setKg} unit="كغ" /></FormRow>
        <FormRow label="تاريخ الحصاد"><DatePill date={date} onChange={setDate} /></FormRow>
        <FormRow label="جودة المحصول">
          <Select value={quality} onChange={setQuality} label="الجودة" style={{ minWidth: 126 }} options={Object.entries(QUALITY_AR).map(([value, label]) => ({ value, label }))} />
        </FormRow>
        <ErrorBox error={error} />
        <Button label="إضافة" onPress={save} loading={busy} disabled={!(Number(kg) > 0)} />
      </Card>
      <Note>الوزن بالعربة الذكية يتسجّل وحدو من شاشة العربة.</Note>
    </Screen>
  );
}
