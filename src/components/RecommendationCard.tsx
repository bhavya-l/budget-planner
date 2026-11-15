import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Spacing, font } from '@/constants/theme';
import type { Recommendation } from '@/lib/types';
import { recommendationWhatIfRoute } from '@/lib/recommendationNavigation';

import { Button, Card, Muted, Pill } from './ui';

/**
 * A recommendation shown as a short headline + summary. Details ("Why?")
 * live on a separate screen so the dashboard stays uncluttered.
 */
export function RecommendationCard({
  recommendation,
  compact = false,
  onOpen,
  label = 'Suggestion',
}: {
  recommendation: Recommendation;
  compact?: boolean;
  onOpen?: () => void;
  label?: string;
}) {
  const router = useRouter();
  const details = () => router.push({ pathname: '/recommendation/[id]', params: { id: recommendation.id } });
  const open = onOpen ?? details;

  return (
    <Card onPress={open} style={styles.card}>
      <View style={styles.header}>
        <Pill label={label} color={Colors.primary} background={Colors.primarySoft} />
        {recommendation.status !== 'open' || recommendation.resolved ? (
          <Pill
            label={recommendation.status === 'accepted' ? 'Applied' : recommendation.status === 'dismissed' ? 'Dismissed' : 'Earlier'}
            color={Colors.textMuted}
            background={Colors.fixedSoft}
          />
        ) : null}
      </View>
      <Text style={styles.title}>{recommendation.title}</Text>
      {!compact ? <Muted>{recommendation.summary}</Muted> : null}
      <View style={styles.actions}>
        <Button label="View details" variant="secondary" onPress={event => { event.stopPropagation(); open(); }} style={styles.actionButton} />
        {onOpen ? <Button label="Review suggestion" variant="secondary" onPress={event => { event.stopPropagation(); details(); }} style={styles.actionButton} /> : null}
        {!compact && recommendation.status === 'open' && !recommendation.resolved ? <Button label="Try it in What-if" variant="secondary"
          onPress={event => { event.stopPropagation(); router.push(recommendationWhatIfRoute(recommendation)); }} style={styles.actionButton} /> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.sm },
  header: { flexDirection: 'row', gap: Spacing.sm },
  title: { fontSize: FontSize.md, ...font('600'), color: Colors.text, lineHeight: 22 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.xs },
  actionButton: { paddingVertical: 8 },
});
