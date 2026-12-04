import { useState } from 'react';
import { Image, Pressable } from 'react-native';
import { router } from 'expo-router';
import { Phone, Eye, EyeOff, ArrowLeft } from 'lucide-react-native';
import Screen from '../components/Screen';
import { T, Title, Field, Button, ErrorBox, Note } from '../components/ui';
import { useAuth } from '../lib/auth';
import { errorAr, API_URL } from '../lib/api';
import { IMG } from '../lib/images';
import { C } from '../lib/theme';

export default function Login() {
  const { signIn } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit() {
    setBusy(true); setError(null);
    try { await signIn(phone, password); } catch (e) { setError({ message: errorAr(e) }); }
    setBusy(false);
  }

  return (
    <Screen assistant={false}>
      <Title sub="من فلّاحة لفلّاحة، نكبّروا الخير مع بعضنا.">مرحبا بيك في حصادة</Title>
      <Image source={IMG.register} style={{ width: '100%', height: 150, borderRadius: 22, marginBottom: 20 }} resizeMode="cover" />
      <Field label="رقم الهاتف" icon={Phone} value={phone} onChangeText={setPhone} placeholder="أدخلي رقم هاتفك التونسي" keyboardType="phone-pad" />
      <Field label="كلمة العبور" value={password} onChangeText={setPassword} placeholder="كلمة العبور" secureTextEntry={!show}
        right={<Pressable onPress={() => setShow(!show)} hitSlop={8}>{show ? <Eye size={20} color={C.greenDark} /> : <EyeOff size={20} color={C.greenDark} />}</Pressable>} />
      <ErrorBox error={error} />
      <Button label="ادخلي" icon={ArrowLeft} onPress={submit} loading={busy} disabled={!phone || !password} style={{ marginTop: 6 }} />
      <Pressable onPress={() => router.push('/register')} style={{ marginTop: 18 }}>
        <T w="semibold" center>ما عندكش حساب؟ اعملي حساب جديد</T>
      </Pressable>
      <Note style={{ marginTop: 24 }}>تجربة: 20000001 · hassada2026{'\n'}الخادم: {API_URL}</Note>
    </Screen>
  );
}
