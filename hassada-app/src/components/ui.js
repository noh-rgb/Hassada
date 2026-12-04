// Building blocks shared by every screen. Layout is right-to-left: rows use row-reverse.
import { useState } from 'react';
import { View, Text, Pressable, Modal, ScrollView, ActivityIndicator, TextInput } from 'react-native';
import { ChevronDown, Check, X } from 'lucide-react-native';
import { C, F } from '../lib/theme';

export function T({ w = 'regular', size = 15, color = C.greenDark, center, left, style, children, ...p }) {
  return (
    <Text {...p} style={[{ fontFamily: F[w], fontSize: size, color, lineHeight: size * 1.55,
      textAlign: center ? 'center' : left ? 'left' : 'right', writingDirection: 'rtl' }, style]}>
      {children}
    </Text>
  );
}

export const Row = ({ style, gap = 8, children, ...p }) => (
  <View {...p} style={[{ flexDirection: 'row-reverse', alignItems: 'center', gap }, style]}>{children}</View>
);

export const Card = ({ style, children, soft, ...p }) => (
  <View {...p} style={[{ backgroundColor: soft ? C.greenSoft : C.card, borderRadius: 22, padding: 16,
    borderWidth: soft ? 0 : 1, borderColor: C.border }, style]}>{children}</View>
);

export function Chip({ label, active, onPress, icon: Icon, dropdown, style }) {
  return (
    <Pressable onPress={onPress} style={[{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6,
      paddingHorizontal: 14, height: 38, borderRadius: 19, borderWidth: 1,
      backgroundColor: active ? C.green : C.card, borderColor: active ? C.green : C.border }, style]}>
      {active && !Icon && !dropdown ? <Check size={14} color={C.white} /> : null}
      {Icon ? <Icon size={16} color={active ? C.white : C.greenDark} /> : null}
      <T w="semibold" size={13} color={active ? C.white : C.greenDark}>{label}</T>
      {dropdown ? <ChevronDown size={16} color={active ? C.white : C.greenDark} /> : null}
    </Pressable>
  );
}

export function Button({ label, onPress, variant = 'primary', icon: Icon, loading, disabled, style }) {
  const primary = variant === 'primary';
  return (
    <Pressable onPress={onPress} disabled={disabled || loading} style={({ pressed }) => [{
      height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row-reverse', gap: 8,
      backgroundColor: primary ? C.green : C.card, borderWidth: primary ? 0 : 1.5, borderColor: C.green,
      opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}>
      {loading ? <ActivityIndicator color={primary ? C.white : C.green} /> : <>
        {Icon ? <Icon size={19} color={primary ? C.white : C.green} /> : null}
        <T w="bold" size={15} color={primary ? C.white : C.green}>{label}</T>
      </>}
    </Pressable>
  );
}

// "↑ 8٪" / "↓ 4٪" / "— 0٪"
export function Change({ pct, size = 12 }) {
  if (pct == null) return null;
  const r = Math.round(pct);
  const color = r > 0 ? C.up : r < 0 ? C.down : C.green;
  return <T w="semibold" size={size} color={color}>{r > 0 ? '↑' : r < 0 ? '↓' : '—'} {Math.abs(r)}٪</T>;
}

export const Note = ({ children, style }) => <T size={11} color={C.muted} center style={[{ marginVertical: 10 }, style]}>{children}</T>;
export const Title = ({ children, sub }) => (
  <View style={{ marginTop: 18, marginBottom: 14 }}>
    <T w="bold" size={28}>{children}</T>
    {sub ? <T size={13} color={C.muted}>{sub}</T> : null}
  </View>
);
export const Section = ({ children, right }) => (
  <Row style={{ justifyContent: 'space-between', marginTop: 22, marginBottom: 10 }}>
    <T w="bold" size={20}>{children}</T>{right}
  </Row>
);

export const Loading = () => <View style={{ padding: 40 }}><ActivityIndicator color={C.green} /></View>;
export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <Card style={{ backgroundColor: C.alertBg, borderWidth: 0, marginVertical: 10 }}>
      <T color={C.alertText}>{error.message}</T>
      {onRetry ? <Pressable onPress={onRetry}><T w="bold" color={C.alertText} style={{ marginTop: 6 }}>عاودي ←</T></Pressable> : null}
    </Card>
  );
}

// A dropdown that opens a list from the bottom of the screen.
export function Select({ value, options, onChange, placeholder = 'اختاري', label, chip, style, children }) {
  const [open, setOpen] = useState(false);
  const current = options.find(o => o.value === value);
  return (
    <>
      {children ? <Pressable onPress={() => setOpen(true)}>{children}</Pressable>
        : chip ? <Chip label={current?.label || placeholder} dropdown onPress={() => setOpen(true)} style={style} /> : (
        <Pressable onPress={() => setOpen(true)} style={[{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between',
          backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border, height: 50, paddingHorizontal: 14 }, style]}>
          <T w="medium" color={current ? C.greenDark : C.muted}>{current?.label || placeholder}</T>
          <ChevronDown size={18} color={C.greenDark} />
        </Pressable>
      )}
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setOpen(false)} />
        <View style={{ backgroundColor: C.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, maxHeight: '65%' }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <T w="bold" size={17}>{label || placeholder}</T>
            <Pressable onPress={() => setOpen(false)} hitSlop={10}><X size={22} color={C.greenDark} /></Pressable>
          </Row>
          <ScrollView>
            {options.map(o => (
              <Pressable key={String(o.value)} onPress={() => { onChange(o.value); setOpen(false); }}
                style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: C.border, flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
                <T w={o.value === value ? 'bold' : 'regular'}>{o.label}</T>
                {o.value === value ? <Check size={18} color={C.green} /> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

export function Toggle({ value, onChange }) {
  return (
    <Pressable onPress={() => onChange(!value)} style={{ width: 44, height: 26, borderRadius: 13, padding: 3,
      backgroundColor: value ? C.green : '#CFCFC6', alignItems: value ? 'flex-start' : 'flex-end' }}>
      <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: C.white }} />
    </Pressable>
  );
}

export function Field({ label, icon: Icon, right, style, ...input }) {
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      {label ? <T w="semibold" size={13} style={{ marginBottom: 6 }}>{label}</T> : null}
      <Row style={{ backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: C.border, height: 52, paddingHorizontal: 14 }}>
        <TextInput placeholderTextColor={C.muted} {...input}
          style={{ flex: 1, fontFamily: F.medium, fontSize: 15, color: C.greenDark, textAlign: 'right', writingDirection: 'rtl', height: '100%' }} />
        {Icon ? <Icon size={20} color={C.greenDark} /> : null}
        {right}
      </Row>
    </View>
  );
}

// Green form row used on "add harvest" and "sell": label on the right, control on the left.
export const FormRow = ({ label, children }) => (
  <Row style={{ backgroundColor: C.greenSoft, borderRadius: 14, padding: 12, justifyContent: 'space-between', marginBottom: 12, alignItems: 'flex-start' }}>
    <T w="medium" size={13} style={{ flexShrink: 0 }}>{label} :</T>
    <View style={{ minWidth: 126, alignItems: 'flex-start' }}>{children}</View>
  </Row>
);
