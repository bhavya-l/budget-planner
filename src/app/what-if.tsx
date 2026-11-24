import { CategoryIcon } from '@/components/CategoryIcon';
import Slider from '@react-native-community/slider';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, Divider, Muted, Pill, Row, Screen, SectionHeader } from '@/components/ui';
import { Colors, FontSize, Spacing, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { useBudget } from '@/lib/store';
import type { BudgetChange } from '@/lib/types';

/**
 * What-if explorer.
 *
 * Direct-manipulation sliders for *flexible* categories only. Fixed /
 * recurring categories are shown but locked. As a slider moves, the "ripple"
 * panel updates live: how much is freed or needed, and what that does to the
 * user's goal. Nothing is saved until "Apply plan".
 */
export default function WhatIfScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ focus?: string; fromRecommendation?: string }>();
  const { state, dispatch, spentByCategory, saveCategoryList, categoriesSaving } = useBudget();
  const [saveError, setSaveError] = useState('');

  const goal = state.goals[0];
  // Category refreshes can return new objects with the same budgets. Only actual
  // saved budget/proposal changes should discard an unsaved slider draft.
  const budgetKey = JSON.stringify(state.categories.map(c => [c.id, c.budget])
    .sort(([a], [b]) => String(a).localeCompare(String(b))));
  const baseline = useMemo(
    () => Object.fromEntries(JSON.parse(budgetKey)) as Record<string, number>,
    [budgetKey],
  );
  const proposal = state.recommendations.find(r => r.id === params.fromRecommendation && !r.resolved &&
    r.changes.length > 0 && r.changes.every(change => Object.hasOwn(baseline, change.categoryId)));
  const proposalKey = JSON.stringify(proposal?.changes ?? []);
  const [draft, setDraft] = useState<Record<string, number>>(baseline);

  // Reset the draft whenever the saved plan changes or we arrive from a recommendation.
  useEffect(() => {
    const next = { ...baseline };
    if (params.fromRecommendation) {
      (JSON.parse(proposalKey) as BudgetChange[]).forEach((c) => {
        next[c.categoryId] = Math.max(0, (next[c.categoryId] ?? 0) + c.delta);
      });
    }
    setDraft(next);
  }, [baseline, params.fromRecommendation, proposalKey]);

  const elastic = state.categories.filter((c) => c.elasticity === 'elastic');
  const fixed = state.categories.filter((c) => c.elasticity === 'fixed');

  const baselineTotal = Object.values(baseline).reduce((a, b) => a + b, 0);
  const draftTotal = Object.values(draft).reduce((a, b) => a + b, 0);
  /** Positive = money freed up compared to the current plan. */
  const freed = baselineTotal - draftTotal;

  const baselineGoalMonthly = goal?.monthlyContribution ?? 0;
  const draftGoalMonthly = Math.round((baselineGoalMonthly + freed) * 100) / 100;
  const contributionValid = !goal || (Number.isFinite(draftGoalMonthly) && draftGoalMonthly >= 0);
  const monthsToGoal = (monthly: number) =>
    goal && monthly > 0 ? Math.ceil((goal.target - goal.saved) / monthly) : null;

  const changed = state.categories.filter((c) => draft[c.id] !== baseline[c.id]);
  const dirty = changed.length > 0;

  const apply = async () => {
    // Validate before any dispatch so an invalid proposal cannot partially apply.
    if (!dirty || !contributionValid || categoriesSaving) return;
    setSaveError('');
    try {
      await saveCategoryList(state.categories.map(c => ({ ...c, budget: draft[c.id] ?? c.budget })));
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Could not save plan.');
      return;
    }
    if (goal && freed !== 0) {
      dispatch({ type: 'UPDATE_GOAL', goalId: goal.id, patch: { monthlyContribution: draftGoalMonthly } });
    }
    if (proposal) {
      dispatch({
        type: 'SET_RECOMMENDATION_STATUS',
        recommendationId: proposal.id,
        status: 'accepted',
      });
      router.setParams({ fromRecommendation: '' });
    }
  };

  return (
    <Screen>
      <Muted>Drag a flexible category and watch what it frees up. Nothing changes until you apply.</Muted>

      {/* Ripple panel — updates live as sliders move */}
      <Card style={[styles.ripple, dirty && styles.rippleActive]}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted>{freed >= 0 ? 'Freed up each month' : 'Extra needed each month'}</Muted>
          <Text style={[styles.rippleNumber, { color: freed >= 0 ? Colors.onPace : Colors.approaching }]}>
            {formatMoney(Math.abs(freed))}
          </Text>
        </Row>
        {goal ? (
          <>
            <Divider />
            <Row style={{ justifyContent: 'space-between' }}>
              <Pressable onPress={() => router.push('/goals')} hitSlop={6}>
                <Text style={styles.goalLink}>Toward {goal.name} ›</Text>
              </Pressable>
              <Row>
                <Muted>{formatMoney(baselineGoalMonthly)}/mo</Muted>
                <Muted>→</Muted>
                <Text style={styles.rippleValue}>{formatMoney(Math.max(0, draftGoalMonthly))}/mo</Text>
              </Row>
            </Row>
            <Row style={{ justifyContent: 'space-between' }}>
              <Muted>Reach it in</Muted>
              <Row>
                <Muted>{monthsToGoal(baselineGoalMonthly) ?? '—'} mo</Muted>
                <Muted>→</Muted>
                <Text style={styles.rippleValue}>{monthsToGoal(draftGoalMonthly) ?? '—'} mo</Text>
              </Row>
            </Row>
          </>
        ) : null}
        {!dirty ? <Muted>Move a slider below to see the ripple effect.</Muted> : null}
      </Card>

      <SectionHeader title="Flexible" />
      <Card style={{ gap: Spacing.md }}>
        {elastic.map((c, i) => {
          const value = draft[c.id] ?? 0;
          const delta = value - baseline[c.id];
          const spent = spentByCategory[c.id] ?? 0;
          const max = Math.max(300, Math.ceil((baseline[c.id] * 2) / 50) * 50);
          const focused = params.focus === c.id;
          return (
            <View key={c.id} style={[styles.sliderBlock, focused && styles.focused]}>
              {i > 0 && !focused ? <Divider /> : null}
              <Row style={{ justifyContent: 'space-between' }}>
                <Row style={{ flex: 1 }}><CategoryIcon category={c} size={28} /><Text style={styles.sliderName}>{c.name}</Text></Row>
                <Row>
                  {delta !== 0 ? (
                    <Pill
                      label={formatMoney(delta, { sign: true })}
                      color={delta < 0 ? Colors.onPace : Colors.approaching}
                      background={delta < 0 ? Colors.onPaceSoft : Colors.approachingSoft}
                    />
                  ) : null}
                  <Text style={styles.sliderValue}>{formatMoney(value)}</Text>
                </Row>
              </Row>
              <Slider
                minimumValue={0}
                maximumValue={max}
                step={5}
                value={value}
                onValueChange={(v) => setDraft((d) => ({ ...d, [c.id]: v }))}
                minimumTrackTintColor={Colors.elastic}
                maximumTrackTintColor={Colors.border}
                thumbTintColor={Colors.elastic}
              />
              <Muted>
                Spent {formatMoney(spent)} so far
                {value < spent ? ' · below what you have already spent' : ''}
              </Muted>
            </View>
          );
        })}
      </Card>

      <SectionHeader title="Fixed (not adjustable here)" />
      <Card style={{ gap: 0 }}>
        {fixed.map((c, i) => (
          <View key={c.id}>
            {i > 0 ? <Divider /> : null}
            <Row style={styles.fixedRow}>
              <Row style={{ flex: 1 }}><CategoryIcon category={c} size={28} /><Text style={styles.sliderName}>{c.name}</Text></Row>
              <Row>
                <Pill label="Recurring" />
                <Text style={styles.sliderValue}>{formatMoney(baseline[c.id])}</Text>
              </Row>
            </Row>
          </View>
        ))}
        <Muted style={{ marginTop: Spacing.sm }}>
          Recurring bills are left alone so suggestions never ask you to cut what you can&apos;t.
        </Muted>
      </Card>

      {!contributionValid ? <Card><View accessibilityRole="alert"><Body>
        {Number.isFinite(draftGoalMonthly)
          ? `This plan needs ${formatMoney(-draftGoalMonthly)} more than the amount available from your monthly goal contribution. Reduce planned spending before applying.`
          : 'This plan contains an invalid contribution amount. Adjust the plan before applying.'}
      </Body></View></Card> : null}
      {saveError ? <Text accessibilityRole="alert">{saveError}</Text> : null}
      <Row>
        <Button label="Reset" variant="secondary" onPress={() => setDraft(baseline)} disabled={!dirty} style={{ flex: 1 }} />
        <Button label={categoriesSaving ? 'Saving…' : 'Apply plan'} onPress={apply} disabled={!dirty || !contributionValid || categoriesSaving} style={{ flex: 2 }} />
      </Row>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ripple: {},
  rippleActive: { backgroundColor: Colors.surfaceStrong },
  rippleNumber: { fontSize: FontSize.xl, ...font('700') },
  rippleValue: { fontSize: FontSize.md, ...font('600'), color: Colors.text },
  goalLink: { fontSize: FontSize.sm, color: Colors.primary, ...font('500') },
  sliderBlock: { gap: 2 },
  focused: {
    backgroundColor: Colors.elasticSoft,
    marginHorizontal: -Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: 12,
  },
  sliderName: { fontSize: FontSize.md, ...font('500'), color: Colors.text },
  sliderValue: { fontSize: FontSize.md, ...font('600'), color: Colors.text, minWidth: 56, textAlign: 'right' },
  fixedRow: { justifyContent: 'space-between', paddingVertical: Spacing.sm },
});
