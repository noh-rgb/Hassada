// Bottom navigation from the design, right to left: الرئيسية · مخزوني · الأسعار · قارن · الأسواق · حسابي
import { View, Pressable } from 'react-native';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { House, Store, Warehouse, ChartNoAxesColumn, MapPin, User } from 'lucide-react-native';
import { C } from '../../lib/theme';
import { T } from '../../components/ui';

const TABS = {
  index: ['الرئيسية', House], inventory: ['مخزوني', Warehouse], prices: ['الأسعار', Store],
  compare: ['قارن', ChartNoAxesColumn], markets: ['الأسواق', MapPin], account: ['حسابي', User],
};

function TabBar({ state }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: 'row-reverse', backgroundColor: C.card, borderTopWidth: 1, borderColor: C.border,
      paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 6 }}>
      {state.routes.map((route, i) => {
        const [label, Icon] = TABS[route.name] || [route.name, House];
        const active = state.index === i;
        return (
          <Pressable key={route.key} onPress={() => { if (!active) router.navigate(route.name === 'index' ? '/' : `/${route.name}`); }}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 14, backgroundColor: active ? C.greenSoft : 'transparent' }}>
            <Icon size={22} color={active ? C.green : C.muted} strokeWidth={active ? 2.2 : 1.8} />
            <T w={active ? 'bold' : 'regular'} size={11} color={active ? C.greenDark : C.muted} center>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={props => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      {Object.keys(TABS).map(name => <Tabs.Screen key={name} name={name} />)}
    </Tabs>
  );
}
