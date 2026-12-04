// النصائح الفلاحية: one article with steps; save it for later.
import { View, Image, Pressable } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { CircleCheck, Bookmark } from 'lucide-react-native';
import Screen from '../../components/Screen';
import { T, Row, Card, Note, Loading, ErrorBox } from '../../components/ui';
import { useApi } from '../../lib/useApi';
import { api } from '../../lib/api';
import { C } from '../../lib/theme';
import { IMG, cropImage } from '../../lib/images';

export default function Tip() {
  const { id } = useLocalSearchParams();
  const { data, error, loading, reload, setData } = useApi(`/tips/${id}`);
  const t = data?.tip;

  async function toggleSave() {
    const saved = !t.saved;
    setData({ tip: { ...t, saved } });
    try { await api(`/tips/${t.id}/save`, { method: saved ? 'POST' : 'DELETE' }); } catch { reload(); }
  }

  return (
    <Screen back assistant={false}>
      <ErrorBox error={error} onRetry={reload} />
      {!t ? (loading ? <Loading /> : null) : (
        <Card style={{ padding: 0, overflow: 'hidden', marginTop: 4 }}>
          <Image source={t.image_url ? { uri: t.image_url } : t.crop === 'olive' || !t.crop ? IMG.oliveTip : cropImage(t.crop)}
            style={{ width: '100%', height: 190 }} resizeMode="cover" />
          <View style={{ padding: 18 }}>
            <T w="semibold" size={12} color={C.alertText}>{t.label_ar}</T>
            <T w="bold" size={23} style={{ marginVertical: 6 }}>{t.title_ar}</T>
            {t.intro_ar ? <T size={14} color={C.muted}>{t.intro_ar}</T> : null}
            {t.steps_ar.map((s, i) => (
              <Row key={i} gap={10} style={{ marginTop: 12, alignItems: 'flex-start' }}>
                <CircleCheck size={20} color={C.green} />
                <T size={14} style={{ flex: 1 }}>{s}</T>
              </Row>
            ))}
            <Pressable onPress={toggleSave} style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
              <T w="semibold" size={13}>{t.saved ? 'محفوظة في نصائحك' : 'احتفظي بالنصيحة'}</T>
              <Bookmark size={22} color={C.green} fill={t.saved ? C.green : 'transparent'} />
            </Pressable>
          </View>
        </Card>
      )}
      {t ? <Note>{t.disclaimer_ar}</Note> : null}
    </Screen>
  );
}
