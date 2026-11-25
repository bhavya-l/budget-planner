import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CategoryBudgetGraph } from '@/components/CategoryBudgetGraph';
import { OverallGraph, useBudgetSeries } from '@/components/OverallGraph';
import { Button, Card, Muted, Row, Screen } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import type { Period } from '@/lib/graph';

type GraphView = 'overall' | 'category';

/**
 * Graph detail — toggle between the overall spending line and the
 * per-category bar chart for the selected day / week / month.
 */
export default function GraphScreen() {
  const router = useRouter();
  const [view, setView] = useState<GraphView>('overall');
  const [period, setPeriod] = useState<Period>('month');
  const { window, series } = useBudgetSeries(period);

  return (
    <Screen>
      <View style={styles.viewToggle}>
        {(
          [
            { id: 'overall', label: 'Overall budget' },
            { id: 'category', label: 'Budget per category' },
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
          ? 'Green while under the budget line; red when spending goes above it.'
          : 'Solid bars are spending. Dotted outlines are each category’s limit.'}
      </Muted>

      <Button label="Adjust the plan in What-if" variant="secondary" onPress={() => router.push('/what-if')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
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
