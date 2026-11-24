import { CategoryIcon } from '@/components/CategoryIcon';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, Muted, Pill, Row, Screen, SectionHeader, Subtitle } from '@/components/ui';
import { Colors, FontSize, Spacing, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { useBudget } from '@/lib/store';
import { useSuggestions } from '@/lib/useSuggestions';
import { recommendationWhatIfRoute } from '@/lib/recommendationNavigation';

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
  const [showCalculations, setShowCalculations] = useState(false);
  const snapshot = useMemo(() => ({ categories: state.categories, archivedCategories: state.archivedCategories, transactions: state.transactions, goals: state.goals }),
    [state.categories, state.archivedCategories, state.transactions, state.goals]);
  // Detail navigation only reads verified cached advice; it never starts generation.
  const generated = useSuggestions(snapshot, { generate: false });
  const rec = state.recommendations.find((r) => r.id === id);

  if (!rec) {
    return (
      <Screen>
        <Body>{generated.loading ? 'Loading suggestion…' : generated.error || 'This suggestion is no longer available for your current spending.'}</Body>
      </Screen>
    );
  }

  const accept = async () => {
    if (!rec.changes.length || rec.resolved || categoriesSaving) return;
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

  const candidate = rec.generated?.verifiedCandidate;
  // Older saved suggestions can still contain this removed evidence sentence.
  const evidence = rec.periodType === 'daily' ? rec.evidence.filter(item => item !==
    'This daily amount is a guide. It stays the same throughout the day and does not change your budget.') : rec.evidence;
  const figures: { label: string; amount: number }[] = [];
  const figure = (label: string, key: string, overLabel?: string) => {
    const raw = candidate?.[key];
    if (typeof raw !== 'string' || !raw.trim() || !Number.isFinite(Number(raw))) return;
    const amount = Number(raw);
    figures.push({ label: amount < 0 && overLabel ? overLabel : label,
      amount: amount < 0 && overLabel ? Math.abs(amount) : amount });
  };
  if (rec.periodType === 'daily') {
    figure('Spent today', 'spentToday');
    figure('Suggested amount for today', 'dailyAllowance');
    figure('Left in your monthly budget', 'monthlyRemainingBudget', 'Over your monthly budget');
  } else {
    figure('Spent this month', 'spent');
    figure('Monthly budget', 'budget');
    figure('Left this month', 'remainingBudget', 'Over your monthly budget');
  }

  return (
    <Screen>
      <Pill label={rec.periodType === 'daily' ? 'Daily goal' : 'Monthly budget'} color={Colors.primary} background={Colors.primarySoft} />
      <Subtitle style={styles.heading}>{rec.title}</Subtitle>
      <Body style={styles.readable}>{rec.summary}</Body>

      {figures.length ? <Card style={{ gap: Spacing.md }}>
        {figures.map(item => <View key={item.label} style={styles.figureRow}>
          <Muted style={{ flexShrink: 1 }}>{item.label}</Muted>
          <Text style={styles.figureAmount}>{formatMoney(item.amount)}</Text>
        </View>)}
        {rec.periodType === 'daily' ? <Muted style={styles.evidenceText}>Today's amount is a planning guide, not a separate budget. It stays the same throughout the day.</Muted> : null}
      </Card> : null}

      <SectionHeader title="Why this matters" />
      <Card>
        <Body style={styles.readable}>{rec.why}</Body>
      </Card>
      {rec.practicalSuggestion ? <>
        <SectionHeader title="What you can do" />
        <Card><Body style={styles.readable}>{rec.practicalSuggestion}</Body></Card>
      </> : null}

      <Button label={showCalculations ? 'Hide calculation details' : 'View calculation details'} variant="ghost"
        accessibilityRole="button" accessibilityState={{ expanded: showCalculations }}
        onPress={() => setShowCalculations(value => !value)} />
      {showCalculations ? <Card style={{ gap: Spacing.md }}>
        <Text style={styles.evidenceHeading}>Based on your recorded spending</Text>
        {evidence.map((e, i) => (
          <Row key={i} style={{ alignItems: 'flex-start' }}>
            <Text style={styles.bullet}>{i + 1}.</Text>
            <Muted style={[styles.evidenceText, { flex: 1 }]}>{e}</Muted>
          </Row>
        ))}
      </Card> : null}

      {rec.changes.length > 0 ? <>
      <SectionHeader title="What would change" />
      <Card>
        {rec.changes.map((c) => {
          const cat = categoryById(c.categoryId);
          return (
            <View key={c.categoryId} style={styles.changeRow}>
              <Row style={{ flex: 1 }}><CategoryIcon category={cat} size={28} />
                <Text style={styles.changeName}>{cat?.name ?? 'Unavailable category'}</Text></Row>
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
      </> : <Muted>This is advice only. Your budgets have not changed.</Muted>}

      {rec.status === 'open' && !rec.resolved ? (
        <>
          {saveError ? <Text accessibilityRole="alert">{saveError}</Text> : null}
          {rec.changes.length > 0 ? <Button label={categoriesSaving ? 'Saving…' : 'Apply this change'} onPress={accept} disabled={categoriesSaving} /> : null}
          <Button
            label={rec.changes.length ? 'Try it in What-if first' : 'Try it in What-if'}
            variant="secondary"
            onPress={() => router.push(recommendationWhatIfRoute(rec))}
          />
          <Button label="Not now" variant="ghost" onPress={dismiss} />
        </>
      ) : (
        <Muted style={{ textAlign: 'center' }}>
          {rec.status === 'accepted' ? 'You applied this suggestion.' : rec.status === 'dismissed' ? 'You dismissed this suggestion.' : 'This suggestion is no longer current for your spending or budget period.'}
        </Muted>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 28, lineHeight: 36 },
  readable: { lineHeight: 26 },
  evidenceText: { lineHeight: 22 },
  evidenceHeading: { color: Colors.text, fontSize: FontSize.md, ...font('600') },
  figureRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  figureAmount: { color: Colors.text, fontSize: FontSize.lg, ...font('600') },
  bullet: { color: Colors.textMuted, fontSize: FontSize.md },
  changeRow: { gap: Spacing.xs, paddingVertical: Spacing.xs },
  changeName: { fontSize: FontSize.md, color: Colors.text, ...font('500') },
  changeNew: { fontSize: FontSize.md, color: Colors.text, ...font('600') },
});
