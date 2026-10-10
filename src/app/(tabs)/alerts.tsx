import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import type React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Card, Divider, Muted, Row, Screen, SectionHeader, Title } from '@/components/ui';
import { Colors, FontSize, Spacing } from '@/constants/theme';
import { formatRelative } from '@/lib/format';
import { useBudget } from '@/lib/store';
import type { AppNotification, NotificationType } from '@/lib/types';

/**
 * Alerts — the notification system (Figure 4).
 *
 * Only meaningful interruptions appear here: approaching a limit, a shift in
 * habits, a new suggestion. Preferences live right underneath so users can
 * tune what reaches them (the report's mitigation for notification fatigue).
 */

const typeMeta: Record<NotificationType, { icon: React.ComponentProps<typeof Ionicons>['name']; color: string; label: string }> = {
  limit: { icon: 'speedometer-outline', color: Colors.approaching, label: 'Approaching limit' },
  habit: { icon: 'trending-down-outline', color: Colors.elastic, label: 'Habit change' },
  recommendation: { icon: 'bulb-outline', color: Colors.primary, label: 'Suggestion' },
  summary: { icon: 'calendar-outline', color: Colors.textMuted, label: 'Summary' },
};

export default function AlertsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { state, dispatch } = useBudget();
  const prefs = state.settings.notifications;
  const unread = state.notifications.filter((n) => !n.read).length;

  const openNotification = (n: AppNotification) => {
    dispatch({ type: 'MARK_NOTIFICATION_READ', notificationId: n.id });
    if (n.recommendationId) {
      router.push({ pathname: '/recommendation/[id]', params: { id: n.recommendationId } });
    } else if (n.categoryId) {
      router.push({ pathname: '/category/[id]', params: { id: n.categoryId } });
    }
  };

  return (
    <Screen style={{ paddingTop: insets.top + Spacing.md }}>
      <Title>Alerts</Title>
      <Muted>We only reach out when there is something worth a look.</Muted>

      <SectionHeader
        title={unread > 0 ? `${unread} new` : 'Recent'}
        action={unread > 0 ? 'Mark all read' : undefined}
        onAction={() => dispatch({ type: 'MARK_ALL_NOTIFICATIONS_READ' })}
      />
      <Card style={{ gap: 0 }}>
        {state.notifications.length === 0 ? <Body>All quiet.</Body> : null}
        {state.notifications.map((n, i) => {
          const meta = typeMeta[n.type];
          return (
            <View key={n.id}>
              {i > 0 ? <Divider /> : null}
              <Pressable onPress={() => openNotification(n)} style={styles.item}>
                <View style={[styles.iconWrap, { backgroundColor: `${meta.color}1A` }]}>
                  <Ionicons name={meta.icon} size={18} color={meta.color} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Muted>{meta.label}</Muted>
                    <Muted>{formatRelative(n.date)}</Muted>
                  </Row>
                  <Text style={[styles.itemTitle, !n.read && styles.unread]}>{n.title}</Text>
                  <Muted>{n.body}</Muted>
                </View>
                {!n.read ? <View style={styles.dot} /> : null}
              </Pressable>
            </View>
          );
        })}
      </Card>

      <SectionHeader title="What should we tell you about?" />
      <Card style={{ gap: 0 }}>
        <PrefRow
          label="Approaching a category limit"
          hint="A heads-up when a category is on track to go over."
          value={prefs.approachingLimit}
          onChange={(v) => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { approachingLimit: v } })}
        />
        <Divider />
        <PrefRow
          label="Changes in my habits"
          hint="When spending in a category settles higher or lower for a while."
          value={prefs.habitChanges}
          onChange={(v) => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { habitChanges: v } })}
        />
        <Divider />
        <PrefRow
          label="New suggestions"
          hint="When there is a clear way to move toward a goal."
          value={prefs.recommendations}
          onChange={(v) => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { recommendations: v } })}
        />
        <Divider />
        <PrefRow
          label="Weekly summary"
          hint="One short recap each week."
          value={prefs.weeklySummary}
          onChange={(v) => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { weeklySummary: v } })}
        />
      </Card>
    </Screen>
  );
}

function PrefRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Row style={styles.prefRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.prefLabel}>{label}</Text>
        <Muted>{hint}</Muted>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: Colors.primary }} />
    </Row>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', gap: Spacing.md, paddingVertical: Spacing.md, alignItems: 'flex-start' },
  iconWrap: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontSize: FontSize.md, color: Colors.text, fontWeight: '500', lineHeight: 22 },
  unread: { fontWeight: '700' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.primary, marginTop: 8 },
  prefRow: { paddingVertical: Spacing.md, gap: Spacing.md },
  prefLabel: { fontSize: FontSize.md, color: Colors.text, fontWeight: '500' },
});
