import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Spacing, Tracking, font } from '@/constants/theme';
import { formatRelative } from '@/lib/format';
import { visibleNotifications } from '@/lib/notifications';
import { useBudget } from '@/lib/store';
import { useSuggestions } from '@/lib/useSuggestions';
import { recommendationWhatIfRoute } from '@/lib/recommendationNavigation';
import { Button, Card, Muted, Pill, Row } from './ui';

/** One daily recommendation at a time, reusing the generated-advice cache. */
export function HomeSuggestions() {
  const { state, dispatch } = useBudget();
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const snapshot = useMemo(() => ({ categories: state.categories, archivedCategories: state.archivedCategories, transactions: state.transactions, goals: state.goals }),
    [state.categories, state.archivedCategories, state.transactions, state.goals]);
  const generated = useSuggestions(snapshot);
  const recommendations = useMemo(() => [...new Map(state.recommendations
    .filter(r => r.status === 'open' && !r.resolved && r.periodType === 'daily')
    .map(r => [r.id, r])).values()], [state.recommendations]);
  const alerts = visibleNotifications(state.notifications);
  const position = Math.max(0, recommendations.findIndex(r => r.id === selectedId));
  const item = recommendations[position];
  const alert = item ? alerts.find(n => n.recommendationId === item.id) : undefined;
  useEffect(() => {
    // Preserve the selected recommendation across reordering/updates. Removing or
    // dismissing it selects a valid remaining item, including an empty list.
    const nextId = item?.id ?? null;
    if (selectedId !== nextId) setSelectedId(nextId);
  }, [item?.id, selectedId]);
  const move = (direction: number) => {
    if (recommendations.length > 1) {
      setSelectedId(recommendations[(position + direction + recommendations.length) % recommendations.length].id);
    }
  };
  const open = () => {
    if (!item) return;
    alerts.filter(n => n.recommendationId === item.id)
      .forEach(n => dispatch({ type: 'MARK_NOTIFICATION_READ', notificationId: n.id }));
    router.push({ pathname: '/recommendation/[id]', params: { id: item.id } });
  };

  return <View style={{ gap: Spacing.sm }}>
    <Pressable accessibilityRole="button" accessibilityLabel="Daily suggestions, see details" onPress={() => router.push('/suggestions')} style={styles.sectionHeader}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>Daily suggestions</Text>
        <Muted>Based on your recorded spending</Muted>
      </View>
      <Text style={styles.sectionMore}>Details</Text>
      <Ionicons name="chevron-forward" size={16} color={Colors.primary} />
    </Pressable>
    <Card style={[{ gap: Spacing.sm }, item ? styles.suggestionCard : undefined]}>
      {item ? <>
        <Row style={styles.suggestionHeader}>
          <Row style={{ flex: 1, flexWrap: 'wrap' }}>
            <Pill label="Daily goal" color={Colors.primary} background={Colors.primarySoft} />
            <Muted>{alert && !alert.read ? 'New · ' : ''}{formatRelative(alert?.date ?? item.createdAt)}</Muted>
          </Row>
          {alert ? <Pressable accessibilityRole="button" accessibilityLabel={`Dismiss notification for ${item.title}`}
            onPress={() => dispatch({ type: 'DISMISS_NOTIFICATION', notificationId: alert.id })} style={styles.iconButton}>
            <Ionicons name="close" size={18} color={Colors.textMuted} />
          </Pressable> : null}
        </Row>
        <Pressable accessibilityRole="button" accessibilityLabel={`Review ${item.title}`} onPress={open} style={styles.suggestionContent}>
          <Text numberOfLines={2} style={styles.title}>{item.title}</Text>
          <Text numberOfLines={2} style={[styles.summary, styles.suggestionSummary]}>{item.summary}</Text>
        </Pressable>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Row style={{ flexWrap: 'wrap' }}>
          <Pressable accessibilityRole="button" onPress={open} style={styles.linkButton}>
            <Text style={styles.link}>Review suggestion</Text>
            <Ionicons name="arrow-forward" size={16} color={Colors.primary} />
          </Pressable>
          <Button label="Try it in What-if" variant="secondary" onPress={() => router.push(recommendationWhatIfRoute(item))} />
          </Row>
          {recommendations.length > 1 ? <Row>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous daily suggestion"
              onPress={() => move(-1)} style={styles.iconButton}>
              <Ionicons name="chevron-back" size={18} color={Colors.text} />
            </Pressable>
            <Text accessibilityLiveRegion="polite" style={styles.summary}>{position + 1} of {recommendations.length}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next daily suggestion"
              onPress={() => move(1)} style={styles.iconButton}>
              <Ionicons name="chevron-forward" size={18} color={Colors.text} />
            </Pressable>
          </Row> : null}
        </Row>
      </> : <Muted>{generated.loading ? 'Reviewing your spending for daily suggestions…'
        : 'All quiet. Suggestions and relevant alerts will appear here.'}</Muted>}
    </Card>
    {generated.error ? <View accessibilityRole="alert"><Muted>{generated.error}</Muted></View> : null}
    <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <Pressable accessibilityRole="button" onPress={() => router.push('/suggestions')} style={styles.linkButton}><Text style={styles.footerLink}>All suggestions</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push('/alerts')} style={styles.linkButton}><Text style={styles.footerLink}>All alerts{alerts.length ? ` (${alerts.length})` : ''}</Text></Pressable>
    </Row>
  </View>;
}

const styles = StyleSheet.create({
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionTitle: { fontSize: FontSize.lg, ...font('600'), color: Colors.text, letterSpacing: Tracking.title },
  sectionMore: { fontSize: FontSize.sm, color: Colors.primary, ...font('600'), letterSpacing: Tracking.ui },
  suggestionCard: { minHeight: 200, justifyContent: 'space-between' },
  suggestionHeader: { minHeight: 44, justifyContent: 'space-between' },
  suggestionContent: { gap: Spacing.xs },
  title: { color: Colors.text, fontSize: FontSize.md, ...font('600'), lineHeight: 22, minHeight: 44 },
  suggestionSummary: { minHeight: 40 },
  summary: { color: Colors.textMuted, fontSize: FontSize.sm, lineHeight: 20, ...font('500'), letterSpacing: Tracking.ui },
  link: { color: Colors.primary, fontSize: FontSize.sm, ...font('600') },
  footerLink: { color: Colors.textMuted, fontSize: FontSize.xs, ...font('500') },
  linkButton: { minHeight: 44, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
