import { NotificationList } from '@/components/NotificationList';
import Slider from '@react-native-community/slider';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, Divider, Muted, Row, Screen, SectionHeader, Title } from '@/components/ui';
import { Colors, FontSize, Spacing } from '@/constants/theme';
import { useBudget } from '@/lib/store';

/**
 * Alerts — the notification system (Figure 4).
 *
 * Only meaningful interruptions appear here: approaching a limit, a shift in
 * habits, a new suggestion. Preferences live right underneath so users can
 * tune what reaches them (the report's mitigation for notification fatigue).
 */

export default function AlertsScreen() {
  const insets = useSafeAreaInsets();
  const { state, dispatch } = useBudget();
  const prefs = state.settings.notifications;
  const unread = state.notifications.filter((n) => !n.read).length;

  return (
    <Screen style={{ paddingTop: insets.top + Spacing.md }}>
      <Title>Alerts</Title>
      <Muted>We only reach out when there is something worth a look.</Muted>

      <SectionHeader
        title={unread > 0 ? `${unread} new` : 'Recent'}
        action={unread > 0 ? 'Mark all read' : undefined}
        onAction={() => dispatch({ type: 'MARK_ALL_NOTIFICATIONS_READ' })}
      />
      <NotificationList />
      {/* Shared list is also used by the bell panel. */}
      <SectionHeader title="What should we tell you about?" />
      <Card style={{ gap: 0 }}>
        <PrefRow
          label="Approaching a category limit"
          hint="When monthly spending reaches your chosen percentage."
          value={prefs.approachingLimit}
          onChange={(v) => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { approachingLimit: v } })}
        />
        <Divider />
        <Text style={styles.prefLabel}>Alert threshold: {Math.round(prefs.approachingLimitThreshold * 100)}%</Text>
        <Slider accessibilityLabel="Approaching limit threshold" minimumValue={0.1} maximumValue={1}
          step={0.05} value={prefs.approachingLimitThreshold}
          onSlidingComplete={v => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { approachingLimitThreshold: v } })}
          minimumTrackTintColor={Colors.primary} thumbTintColor={Colors.primary} />
        <Muted>80% is the prototype default. One alert per category per month.</Muted>
        <Divider />
        <PrefRow label="New suggestions" hint="Evidence-backed recommendations, when the service is connected."
          value={prefs.recommendations} onChange={v => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { recommendations: v } })} />
        <PrefRow label="Spending changes" hint="Only verified insights when spending analysis becomes available."
          value={prefs.habitChanges} onChange={v => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { habitChanges: v } })} />
        <Muted>Spending-change alerts and weekly summaries are not available yet. We need verified spending history and an analysis service.</Muted>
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
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: Colors.primary }} />
    </Row>
  );
}

const styles = StyleSheet.create({
  prefRow: { paddingVertical: Spacing.md, gap: Spacing.md },
  prefLabel: { fontSize: FontSize.md, color: Colors.text, fontWeight: '500' },
});
