import { CategoryBudgetGraph } from '@/components/CategoryBudgetGraph';
import { OverallGraph, useBudgetSeries } from '@/components/OverallGraph';
import { Button, Card, Muted, Row } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import type { Period } from '@/lib/graph';
import { useBudget } from '@/lib/store';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

type GraphView = 'overall' | 'category';

/**
 * Budget health: overall line graph and per-category bars for the selected period.
 */
export function OverviewTab({ contentBottomInset }: { contentBottomInset: number }) {
  const router = useRouter();
  const { totalBudget, totalSpent } = useBudget();
  const [view, setView] = useState<GraphView>('overall');
  const [period, setPeriod] = useState<Period>('month');
  const { window, series } = useBudgetSeries(period);
  const monthRatio = totalBudget > 0 ? totalSpent / totalBudget : 0;
  const monthColor =
    monthRatio > 1 ? Colors.overBudget : monthRatio > 0.85 ? Colors.approaching : Colors.onPace;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingBottom: contentBottomInset }]}
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}>
      <Card>
        <Muted>This month</Muted>
        <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={[styles.heroAmount, { color: monthColor }]}>{formatMoney(totalSpent)}</Text>
          <Muted>of {formatMoney(totalBudget)}</Muted>
        </Row>
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              {
                width: `${Math.min(100, Math.round(monthRatio * 100))}%`,
                backgroundColor: monthColor,
              },
            ]}
          />
        </View>
        <Muted>
          {monthRatio > 1
            ? 'Over the monthly plan — open What-if to rebalance.'
            : monthRatio > 0.85
              ? 'Getting close to the monthly plan.'
              : 'Spending is within the monthly plan so far.'}
        </Muted>
      </Card>

      <View style={styles.viewToggle}>
        {(
          [
            { id: 'overall', label: 'Overall' },
            { id: 'category', label: 'By category' },
          ] as const
        ).map((option) => (
          <Pressable
            key={option.id}
            onPress={() => setView(option.id)}
            style={[styles.viewItem, view === option.id && styles.viewItemActive]}>
            <Text style={[styles.viewLabel, view === option.id && styles.viewLabelActive]}>{option.label}</Text>
          </Pressable>
        ))}
      </View>

      <Card>
        <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={styles.windowLabel}>{window.label}</Text>
          <Muted>
            {formatMoney(series.spent)} of {formatMoney(Math.round(series.budget))}
          </Muted>
        </Row>

        {view === 'overall' ? (
          <OverallGraph period={period} onPeriodChange={setPeriod} height={220} />
        ) : (
          <CategoryBudgetGraph period={period} onPeriodChange={setPeriod} height={280} />
        )}
      </Card>

      <Muted style={{ textAlign: 'center' }}>
        {view === 'overall'
          ? 'Green while under the budget line; red when spending goes above it. Tap the budget line for suggestions.'
          : 'Solid bars are spending. Dotted outlines are each category’s limit.'}
      </Muted>

      <Button label="Adjust the plan in What-if" variant="secondary" onPress={() => router.push('/what-if')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { gap: Spacing.lg, paddingRight: Spacing.xs },
  heroAmount: { fontSize: FontSize.xxl, lineHeight: 44, ...font('700'), letterSpacing: Tracking.display },
  track: {
    height: 8,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surfaceStrong,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: Radius.pill },
  viewToggle: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceStrong,
    borderRadius: Radius.pill,
    padding: 3,
    alignSelf: 'stretch',
  },
  viewItem: { flex: 1, paddingVertical: 9, paddingHorizontal: 10, borderRadius: Radius.pill, alignItems: 'center' },
  viewItemActive: { backgroundColor: Colors.background },
  viewLabel: { fontSize: FontSize.sm, color: Colors.textMuted, ...font('500'), letterSpacing: Tracking.ui, textAlign: 'center' },
  viewLabelActive: { color: Colors.text, ...font('600') },
  windowLabel: { fontSize: FontSize.lg, ...font('600'), color: Colors.text },
});
