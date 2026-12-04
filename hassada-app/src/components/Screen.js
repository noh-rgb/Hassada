// Page frame from the design: header (logo + bell or back arrow), the orange assistant button, scrolling content.
import { useState } from 'react';
import { View, ScrollView, Pressable, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Bell, ArrowRight, Sprout } from 'lucide-react-native';
import { C } from '../lib/theme';
import { useAuth } from '../lib/auth';
import { T, Row } from './ui';
import VoiceAssistant from './VoiceAssistant';

export function Header({ back }) {
  const insets = useSafeAreaInsets();
  const { unread } = useAuth();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Row style={{ paddingTop: insets.top + 14, paddingBottom: 14, paddingHorizontal: 20, backgroundColor: C.card, justifyContent: 'space-between' }}>
      <Row gap={8}>
        <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' }}>
          <Sprout size={20} color={C.white} />
        </View>
        <T w="bold" size={26}>حصادة</T>
      </Row>
      <Pressable onPress={back ? goBack : () => router.push('/alerts')} hitSlop={8}
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        {back ? <ArrowRight size={22} color={C.greenDark} /> : <Bell size={21} color={C.greenDark} />}
        {!back && unread > 0 ? <View style={{ position: 'absolute', top: 9, right: 11, width: 8, height: 8, borderRadius: 4, backgroundColor: C.alertText }} /> : null}
      </Pressable>
    </Row>
  );
}

export function AssistantButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', backgroundColor: C.orange, borderRadius: 18,
        paddingHorizontal: 14, height: 36, justifyContent: 'center', marginTop: 4 }}>
        <T w="semibold" size={13}>تحدّثي مع مساعدك الذكي..</T>
      </Pressable>
      <VoiceAssistant visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

export default function Screen({ children, back, assistant = true, onRefresh, refreshing = false }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Header back={back} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40, width: '100%', maxWidth: 560, alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.green} /> : undefined}>
        {assistant ? <AssistantButton /> : null}
        {children}
      </ScrollView>
    </View>
  );
}
