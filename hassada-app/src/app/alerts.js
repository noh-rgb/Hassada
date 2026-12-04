// التنبيهات · ما يفوتك شي
import { useEffect, useState } from 'react';
import { View, Pressable } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { TrendingUp, CloudRain, Store, Sprout, Heart, Tag, Receipt, Truck, Bell } from 'lucide-react-native';
import Screen from '../components/Screen';
import { T, Row, Card, Chip, Title, Note, Loading, ErrorBox } from '../components/ui';
import { useApi } from '../lib/useApi';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { C } from '../lib/theme';

const ICONS = { trending: TrendingUp, rain: CloudRain, store: Store, sprout: Sprout, heart: Heart, tag: Tag, receipt: Receipt, truck: Truck };

function target(link) {
  switch (link?.screen) {
    case 'compare': return { pathname: '/compare', params: link.crop ? { crop: link.crop } : {} };
    case 'weather': return '/weather';
    case 'market': return { pathname: '/markets', params: { id: link.market_id } };
    case 'tip': return link.tip_id ? `/tip/${link.tip_id}` : '/';
    case 'prices': return '/prices';
    default: return '/inventory';
  }
}

export default function Alerts() {
  const params = useLocalSearchParams();
  const [filter, setFilter] = useState(params.filter || 'all');
  useEffect(() => { if (params.filter) setFilter(params.filter); }, [params.filter]);
  const { data, error, loading, reload, setData } = useApi(`/alerts?filter=${filter}`);
  const { setUnread } = useAuth();
  useEffect(() => { if (data) setUnread(data.unread_count); }, [data, setUnread]);

  async function open(n) {
    if (!n.read) api(`/alerts/${n.id}/read`, { method: 'POST' }).catch(() => {});
    router.push(target(n.link));
  }
  async function readAll() {
    await api('/alerts/read-all', { method: 'POST' }).catch(() => {});
    reload();
  }

  const c = data?.counts;
  const tabs = [['all', 'الكل'], ['unread', `غير مقروءة${c ? ` · ${c.unread}` : ''}`], ['tips', 'نصائح'], ['weather', 'الطقس']];
  return (
    <Screen back onRefresh={reload}>
      <Title sub="أسعار، أسواق ومواسم تهمّك.">ما يفوتك شي</Title>
      <Row style={{ flexWrap: 'wrap' }}>
        {tabs.map(([k, l]) => <Chip key={k} label={l} active={filter === k} onPress={() => (k === 'weather' ? router.push('/weather') : setFilter(k))} />)}
      </Row>
      <ErrorBox error={error} onRetry={reload} />
      {!data ? (loading ? <Loading /> : null) : <>
        {data.groups.map((g, gi) => g.items.length ? (
          <View key={g.key}>
            <Row style={{ justifyContent: 'space-between', marginTop: 20, marginBottom: 10 }}>
              <T w="bold" size={20}>{g.label_ar}</T>
              {gi === 0 && data.unread_count > 0 ? <Pressable onPress={readAll}><T w="semibold" size={12}>اعتبار الكل مقروءًا</T></Pressable> : null}
            </Row>
            {g.items.map(n => {
              const Icon = ICONS[n.icon] || Bell;
              return (
                <Pressable key={n.id} onPress={() => open(n)}>
                  <Card style={{ marginBottom: 12, backgroundColor: n.read ? '#EFEDE4' : C.card, borderWidth: n.read ? 0 : 1 }}>
                    <Row gap={12} style={{ alignItems: 'flex-start' }}>
                      <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
                        backgroundColor: n.type === 'weather' ? C.alertBg : C.greenSoft }}>
                        <Icon size={20} color={n.type === 'weather' ? C.alertText : C.green} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Row style={{ justifyContent: 'space-between' }}>
                          <T size={11} color={C.muted}>{n.time_label}</T>
                          {!n.read ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.green }} /> : null}
                        </Row>
                        <T w="bold" size={16}>{n.title_ar}</T>
                        {n.body_ar ? <T size={13} color={C.muted}>{n.body_ar}</T> : null}
                        {n.action_ar ? <T w="semibold" size={12} style={{ marginTop: 4 }}>{n.action_ar} ←</T> : null}
                      </View>
                    </Row>
                  </Card>
                </Pressable>
              );
            })}
          </View>
        ) : null)}
        {!data.groups.some(g => g.items.length) ? <T color={C.muted} center style={{ marginTop: 30 }}>ما ثمّاش تنبيهات هنا.</T> : null}
        <Note>بيانات توضيحية للتجربة، وليست أسعارًا أو توقعات مباشرة.</Note>
      </>}
    </Screen>
  );
}
