import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, Muted, Pill, Row, Screen, SectionHeader, Subtitle } from '@/components/ui';
import { Colors, FontSize, Spacing, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { useBudget } from '@/lib/store';

/**
 * Recommendation detail — explainability.
 *
 * The report requires that the system can say *why* it suggested something
 * in plain language and keep the user in the loop. So this screen shows:
 *   - the reasoning
 *   - the data it is based on
 *   - exactly what would change
 *   - Accept / Try in What-if / Not now
 */
export default function RecommendationDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, dispatch, categoryById, saveCategoryList, categoriesSaving } = useBudget();
  const [saveError, setSaveError] = useState('');
  const rec = state.recommendations.find((r) => r.id === id);

  if (!rec) {
    return (
      <Screen>
        <Body>Suggestion not found.</Body>
      </Screen>
    );
  }

  const accept = async () => {
    if (categoriesSaving) return;
    setSaveError('');
    const deltas = new Map(rec.changes.map(c => [c.categoryId, c.delta]));
    try {
      await saveCategoryList(state.categories.map(c => ({ ...c, budget: Math.max(0, c.budget + (deltas.get(c.id) ?? 0)) })));
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Could not save changes.');
      return;
    }
    dispatch({ type: 'SET_RECOMMENDATION_STATUS', recommendationId: rec.id, status: 'accepted' });
    router.back();
  };

  const dismiss = () => {
    dispatch({ type: 'SET_RECOMMENDATION_STATUS', recommendationId: rec.id, status: 'dismissed' });
    router.back();
  };

  return (
    <Screen>
      <Subtitle>{rec.title}</Subtitle>
      <Body>{rec.summary}</Body>

      <SectionHeader title="Why we suggest this" />
      <Card>
        <Body>{rec.why}</Body>
      </Card>

      <SectionHeader title="Based on" />
      <Card>
        {rec.evidence.map((e, i) => (
          <Row key={i}>
            <Text style={styles.bullet}>•</Text>
            <Muted style={{ flex: 1 }}>{e}</Muted>
          </Row>
        ))}
      </Card>

      <SectionHeader title="What would change" />
      <Card>
        {rec.changes.map((c) => {
          const cat = categoryById(c.categoryId);
          return (
            <View key={c.categoryId} style={styles.changeRow}>
              <Text style={styles.changeName}>
                {cat?.emoji} {cat?.name}
              </Text>
              <Row>
                <Muted>{formatMoney(cat?.budget ?? 0)}</Muted>
                <Muted>→</Muted>
                <Text style={styles.changeNew}>{formatMoney((cat?.budget ?? 0) + c.delta)}</Text>
                <Pill
                  label={formatMoney(c.delta, { sign: true })}
                  color={c.delta < 0 ? Colors.approaching : Colors.onPace}
                  background={c.delta < 0 ? Colors.approachingSoft : Colors.onPaceSoft}
                />
              </Row>
            </View>
          );
        })}
        <Muted>Fixed, recurring categories are never touched by suggestions.</Muted>
      </Card>

      {rec.status === 'open' ? (
        <>
          {saveError ? <Text accessibilityRole="alert">{saveError}</Text> : null}
          <Button label={categoriesSaving ? "Saving…" : "Apply this change"} onPress={accept} disabled={categoriesSaving} />
          <Button
            label="Try it in What-if first"
            variant="secondary"
            onPress={() => router.push({ pathname: '/what-if', params: { fromRecommendation: rec.id } })}
          />
          <Button label="Not now" variant="ghost" onPress={dismiss} />
        </>
      ) : (
        <Muted style={{ textAlign: 'center' }}>
          {rec.status === 'accepted' ? 'You applied this suggestion.' : 'You dismissed this suggestion.'}
        </Muted>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bullet: { color: Colors.textMuted, fontSize: FontSize.md },
  changeRow: { gap: Spacing.xs, paddingVertical: Spacing.xs },
  changeName: { fontSize: FontSize.md, color: Colors.text, ...font('500') },
  changeNew: { fontSize: FontSize.md, color: Colors.text, ...font('600') },
});
