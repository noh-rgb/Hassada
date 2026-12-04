// Small white pill controls used in the green form rows.
import { View, Pressable, TextInput } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { C, F } from '../lib/theme';
import { T, Row } from './ui';

// Number field with a unit: "150 كغ", "4,50 د.ت / كغ"
export function NumberPill({ value, onChange, unit, decimals = false }) {
  return (
    <Row gap={4} style={{ alignSelf: 'flex-start', backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.border, height: 40, paddingHorizontal: 12 }}>
      <TextInput value={value} onChangeText={t => onChange(t.replace(',', '.').replace(/[^\d.]/g, ''))}
        keyboardType="decimal-pad" placeholder="0" placeholderTextColor={C.muted}
        style={{ width: 64, fontFamily: F.bold, fontSize: 14, color: C.greenDark, textAlign: 'center', height: '100%' }} />
      <T w="bold" size={13}>{unit}</T>
    </Row>
  );
}

// Day picker: "1/11/2026" with − / + buttons (no date past today).
export function DatePill({ date, onChange }) {
  const shift = d => {
    const n = new Date(date); n.setDate(n.getDate() + d);
    if (n <= new Date()) onChange(n);
  };
  return (
    <Row gap={6} style={{ backgroundColor: C.card, borderRadius: 20, borderWidth: 1, borderColor: C.border, height: 40, paddingHorizontal: 8 }}>
      <Pressable onPress={() => shift(1)} hitSlop={6}><Plus size={16} color={C.greenDark} /></Pressable>
      <View style={{ minWidth: 80 }}><T w="bold" size={13} center>{date.getDate()}/{date.getMonth() + 1}/{date.getFullYear()}</T></View>
      <Pressable onPress={() => shift(-1)} hitSlop={6}><Minus size={16} color={C.greenDark} /></Pressable>
    </Row>
  );
}
