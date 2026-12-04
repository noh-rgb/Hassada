// "تحدّثي مع مساعدك الذكي": type (or dictate with the phone keyboard's microphone) a command in
// Tunisian Arabic, Arabizi or French. The backend understands it; the answer is read aloud.
import { useState } from 'react';
import { Modal, View, Pressable, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { Mic, Send, X } from 'lucide-react-native';
import { C, F } from '../lib/theme';
import { api } from '../lib/api';
import { T, Row, Chip } from './ui';

const ROUTES = {
  home: '/', inventory: '/inventory', prices: '/prices', compare: '/compare', markets: '/markets', map: '/markets',
  account: '/account', weather: '/weather', alerts: '/alerts', add_harvest: '/add-harvest', tips: '/', cart: '/',
};
const EXAMPLES = ['بقدّاش الطماطم اليوم؟', 'قدّاش الوزن؟', 'روح لمخزوني', 'افتح الطقس'];
const HELP = 'تنجّمي تقولي: بقدّاش الطماطم، قدّاش الوزن، سجّل الطماطم، ولا روح للأسعار.';

export default function VoiceAssistant({ visible, onClose }) {
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);

  async function send(t = text) {
    if (!t.trim()) return;
    setBusy(true);
    try {
      const r = await api('/voice', { method: 'POST', body: { text: t } });
      let answer = r.reply_ar;
      if (r.intent === 'read_weight') answer = r.data ? `الوزن الصافي ${r.data.net_kg} كيلو` : 'ما ثمّاش وزن من العربة توّا.';
      if (r.intent === 'navigate' && ROUTES[r.slots?.screen]) {
        onClose(); setText(''); setReply(null);
        router.push(ROUTES[r.slots.screen]);
        return;
      }
      if (r.intent === 'unknown' || r.intent === 'help') answer = answer || HELP;
      setReply(answer || HELP);
      Speech.speak(answer || HELP, { language: 'ar' });
    } catch (e) {
      setReply(e.message);
    } finally { setBusy(false); }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ backgroundColor: C.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 34 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T w="bold" size={18}>مساعدك الذكي</T>
            <Pressable onPress={onClose} hitSlop={10}><X size={22} color={C.greenDark} /></Pressable>
          </Row>
          <T size={13} color={C.muted} style={{ marginBottom: 12 }}>اكتبي ولا اضغطي على المايكرو في الكلافيي وأحكي بالتونسي.</T>
          <Row style={{ flexWrap: 'wrap', marginBottom: 14 }}>
            {EXAMPLES.map(e => <Chip key={e} label={e} onPress={() => { setText(e); send(e); }} />)}
          </Row>
          {reply ? (
            <View style={{ backgroundColor: C.greenSoft, borderRadius: 14, padding: 14, marginBottom: 12 }}>
              <T w="medium">{reply}</T>
            </View>
          ) : null}
          <Row>
            <View style={{ flex: 1, flexDirection: 'row-reverse', alignItems: 'center', backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 12, height: 50 }}>
              <Mic size={18} color={C.muted} />
              <TextInput value={text} onChangeText={setText} onSubmitEditing={() => send()} placeholder="شنوّة تحبّ تعرف؟" placeholderTextColor={C.muted}
                style={{ flex: 1, fontFamily: F.medium, fontSize: 15, textAlign: 'right', color: C.greenDark, marginRight: 8, height: '100%' }} />
            </View>
            <Pressable onPress={() => send()} disabled={busy} style={{ width: 50, height: 50, borderRadius: 14, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
              <Send size={20} color={C.white} style={{ transform: [{ scaleX: -1 }] }} />
            </Pressable>
          </Row>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
