import { NotificationList } from '@/components/NotificationList';
import Slider from '@react-native-community/slider';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { Card, Divider, Muted, Row, Screen, SectionHeader } from '@/components/ui';
import { Colors, FontSize, Spacing, font } from '@/constants/theme';
import { useBudget } from '@/lib/store';

/**
 * Alerts — the notification system (Figure 4).
 *
 * Only meaningful interruptions appear here: approaching a limit, a shift in
 * habits, a new suggestion. Preferences live right underneath so users can
 * tune what reaches them (the report's mitigation for notification fatigue).
 */

export default function AlertsScreen() {
  const { state, dispatch } = useBudget();
  const prefs = state.settings.notifications;
  const unread = state.notifications.filter((n) => !n.read).length;

  return (
    <Screen>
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
        <PrefRow label="Daily goal alerts" hint="Notifications about your advisory daily spending goals."
          value={prefs.dailyGoals} onChange={v => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { dailyGoals: v } })} />
        <Divider />
        <PrefRow label="Monthly budget alerts" hint="Monthly category limits and monthly recommendation notifications."
          value={prefs.monthlyBudget} onChange={v => dispatch({ type: 'UPDATE_NOTIFICATION_PREFS', patch: { monthlyBudget: v } })} />
        <Divider />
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
        <PrefRow label="New suggestions" hint="Recommendation notifications in enabled daily and monthly groups. Suggestions stay available when alerts are off."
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
  prefLabel: { fontSize: FontSize.md, color: Colors.text, ...font('500') },
});
