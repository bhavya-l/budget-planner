import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Spacing, Tracking, font } from '@/constants/theme';
import { formatRelative } from '@/lib/format';
import { relatedRecommendation } from '@/lib/homeSuggestions';
import { visibleNotifications } from '@/lib/notifications';
import { useBudget } from '@/lib/store';
import { Card, Muted, Pill, Row } from './ui';

/** A manually browsed preview keeps Home short as suggestions accumulate. */
export function HomeSuggestions() {
  const { state, dispatch } = useBudget();
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const recommendations = state.recommendations.filter(r => r.status === 'open');
  const alerts = visibleNotifications(state.notifications);
  const items = [
    ...recommendations.map(r => ({ id: `suggestion:${r.id}`, title: r.title, body: r.summary,
      recommendationId: r.id, alert: alerts.find(n => n.recommendationId === r.id) })),
    ...alerts.filter(n => !recommendations.some(r => r.id === n.recommendationId))
      .map(n => ({ id: n.id, title: n.title, body: n.body, recommendationId: n.recommendationId, alert: n })),
  ];
  const position = Math.min(index, Math.max(0, items.length - 1));
  const item = items[position];
  const linked = item?.alert ? relatedRecommendation(item.alert, alerts, recommendations) : undefined;
  const recommendationId = item?.recommendationId ?? linked?.id;
  const open = () => {
    if (!item) return;
    alerts.filter(n => n.id === item.alert?.id || (recommendationId && n.recommendationId === recommendationId))
      .forEach(n => dispatch({ type: 'MARK_NOTIFICATION_READ', notificationId: n.id }));
    if (recommendationId) router.push({ pathname: '/recommendation/[id]', params: { id: recommendationId } });
    else if (item.alert?.categoryId) router.push({ pathname: '/category/[id]', params: { id: item.alert.categoryId } });
  };

  return <View style={{ gap: Spacing.sm }}>
    <Pressable accessibilityRole="button" accessibilityLabel="Daily suggestions, see details" onPress={() => router.push('/suggestions')} style={styles.sectionHeader}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>Daily suggestions</Text>
        <Muted>Based on your past spending</Muted>
      </View>
      <Text style={styles.sectionMore}>Details</Text>
      <Ionicons name="chevron-forward" size={16} color={Colors.primary} />
    </Pressable>
    <Card style={{ gap: Spacing.sm }}>
      {item ? <>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row style={{ flex: 1, flexWrap: 'wrap' }}>
            <Pill label={item.recommendationId ? 'Suggestion' : 'Budget alert'} color={Colors.primary} background={Colors.primarySoft} />
            {item.alert ? <Muted>{!item.alert.read ? 'New · ' : ''}{formatRelative(item.alert.date)}</Muted> : null}
          </Row>
          {item.alert ? <Pressable accessibilityRole="button" accessibilityLabel={`Dismiss ${item.title}`}
            onPress={() => dispatch({ type: 'DISMISS_NOTIFICATION', notificationId: item.alert!.id })} style={styles.iconButton}>
            <Ionicons name="close" size={18} color={Colors.textMuted} />
          </Pressable> : null}
        </Row>
        <Pressable accessibilityRole="button" accessibilityLabel={`Review ${item.title}`} onPress={open} style={{ gap: Spacing.xs }}>
          <Text numberOfLines={2} style={styles.title}>{item.title}</Text>
          <Text numberOfLines={2} style={styles.summary}>{item.body}</Text>
        </Pressable>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Pressable accessibilityRole="button" onPress={open} style={styles.linkButton}>
            <Text style={styles.link}>{recommendationId ? 'Review suggestion' : 'Review category'}</Text>
            <Ionicons name="arrow-forward" size={16} color={Colors.primary} />
          </Pressable>
          {items.length > 1 ? <Row>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous suggestion" accessibilityState={{ disabled: position === 0 }}
              disabled={position === 0} onPress={() => setIndex(position - 1)} style={[styles.iconButton, position === 0 && styles.disabled]}>
              <Ionicons name="chevron-back" size={18} color={Colors.text} />
            </Pressable>
            <Text accessibilityLiveRegion="polite" style={styles.summary}>{position + 1} / {items.length}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next suggestion" accessibilityState={{ disabled: position === items.length - 1 }}
              disabled={position === items.length - 1} onPress={() => setIndex(position + 1)} style={[styles.iconButton, position === items.length - 1 && styles.disabled]}>
              <Ionicons name="chevron-forward" size={18} color={Colors.text} />
            </Pressable>
          </Row> : null}
        </Row>
      </> : <Muted>All quiet. Suggestions and relevant alerts will appear here.</Muted>}
    </Card>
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
  title: { color: Colors.text, fontSize: FontSize.md, ...font('600'), lineHeight: 22 },
  summary: { color: Colors.textMuted, fontSize: FontSize.sm, lineHeight: 20, ...font('500'), letterSpacing: Tracking.ui },
  link: { color: Colors.primary, fontSize: FontSize.sm, ...font('600') },
  footerLink: { color: Colors.textMuted, fontSize: FontSize.xs, ...font('500') },
  linkButton: { minHeight: 44, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.3 },
});
