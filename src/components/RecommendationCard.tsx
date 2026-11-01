import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Spacing, font } from '@/constants/theme';
import type { Recommendation } from '@/lib/types';

import { Button, Card, Muted, Pill } from './ui';

/**
 * A recommendation shown as a short headline + summary. Details ("Why?")
 * live on a separate screen so the dashboard stays uncluttered.
 */
export function RecommendationCard({
  recommendation,
  compact = false,
}: {
  recommendation: Recommendation;
  compact?: boolean;
}) {
  const router = useRouter();
  const open = () =>
    router.push({ pathname: '/recommendation/[id]', params: { id: recommendation.id } });

  return (
    <Card onPress={open} style={styles.card}>
      <View style={styles.header}>
        <Pill label="Suggestion" color={Colors.primary} background={Colors.primarySoft} />
        {recommendation.status !== 'open' ? (
          <Pill
            label={recommendation.status === 'accepted' ? 'Applied' : 'Dismissed'}
            color={Colors.textMuted}
            background={Colors.fixedSoft}
          />
        ) : null}
      </View>
      <Text style={styles.title}>{recommendation.title}</Text>
      {!compact ? <Muted>{recommendation.summary}</Muted> : null}
      <View style={styles.actions}>
        <Button label="Why this?" variant="secondary" onPress={open} style={styles.actionButton} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.sm },
  header: { flexDirection: 'row', gap: Spacing.sm },
  title: { fontSize: FontSize.md, ...font('600'), color: Colors.text, lineHeight: 22 },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  actionButton: { paddingVertical: 8 },
});
