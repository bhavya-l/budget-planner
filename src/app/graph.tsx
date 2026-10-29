import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { OverallGraph, useBudgetSeries } from '@/components/OverallGraph';
import { Button, Card, Divider, Muted, Pill, ProgressBar, Row, Screen, SectionHeader, statusColor } from '@/components/ui';
import { Colors, FontSize, Spacing } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import type { Period } from '@/lib/graph';
import { useBudget } from '@/lib/store';

/**
 * Graph detail — the overall graph plus the same period split by category.
 *
 * Each category row compares what was spent in the window against that
 * category's share of the plan for the window, with the pace marker showing
 * how far through the window we are. Tap a row for the category's detail.
 */
export default function GraphScreen() {
  const router = useRouter();
  const { state } = useBudget();
  const [period, setPeriod] = useState<Period>('month');
  const { window, series, spentByCategory } = useBudgetSeries(period);

  const rows = state.categories
    .map((c) => {
      const planned = c.budget * window.budgetFraction;
      const spent = spentByCategory[c.id] ?? 0;
      return { category: c, planned, spent, ratio: planned > 0 ? spent / planned : 0 };
    })
    .sort((a, b) => b.spent - a.spent);

  return (
    <Screen>
      <Card>
        <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={styles.windowLabel}>{window.label}</Text>
          <Muted>
            {formatMoney(series.spent)} of {formatMoney(Math.round(series.budget))}
          </Muted>
        </Row>
        <OverallGraph period={period} onPeriodChange={setPeriod} height={220} />
      </Card>

      <SectionHeader title={`By category · ${window.labelInSentence}`} />
      <Card style={{ gap: 0 }}>
        {rows.map(({ category, planned, spent, ratio }, i) => (
          <View key={category.id}>
            {i > 0 ? <Divider /> : null}
            <Pressable
              onPress={() => router.push({ pathname: '/category/[id]', params: { id: category.id } })}
              style={styles.row}>
              <Text style={styles.emoji}>{category.emoji}</Text>
              <View style={{ flex: 1, gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row>
                    <Text style={styles.name}>{category.name}</Text>
                    {category.elasticity === 'fixed' ? (
                      <Pill label="Fixed" color={Colors.fixed} background={Colors.fixedSoft} />
                    ) : null}
                  </Row>
                  <Text style={styles.amount}>
                    {formatMoney(spent)} <Text style={styles.of}>/ {formatMoney(Math.round(planned))}</Text>
                  </Text>
                </Row>
                <ProgressBar value={ratio} pace={series.nowX} color={statusColor(ratio, series.nowX)} height={6} />
              </View>
            </Pressable>
          </View>
        ))}
      </Card>
      <Muted style={{ textAlign: 'center' }}>The thin line marks where you are in the {period}.</Muted>

      <Button label="Adjust the plan in What-if" variant="secondary" onPress={() => router.push('/what-if')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  windowLabel: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  emoji: { fontSize: 20, width: 28, textAlign: 'center' },
  name: { fontSize: FontSize.md, fontWeight: '500', color: Colors.text },
  amount: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.text },
  of: { color: Colors.textMuted, fontWeight: '400' },
});
