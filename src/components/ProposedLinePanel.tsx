import { CategoryIcon } from '@/components/CategoryIcon';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Radius, Spacing, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import type { GraphSeries, PeriodWindow } from '@/lib/graph';
import { useBudget } from '@/lib/store';

import { Button, Muted, Pill, Row } from './ui';

/**
 * Shown when the user taps the proposed line on the graph.
 *
 * Explains the gap between actual spending and the line, then lists concrete
 * ways to close it: open recommendations that trim a category, the categories
 * currently ahead of pace, and a shortcut into What-if.
 */
export function ProposedLinePanel({
  series,
  window,
  spentByCategory,
  onClose,
}: {
  series: GraphSeries;
  window: PeriodWindow;
  spentByCategory: Record<string, number>;
  onClose: () => void;
}) {
  const router = useRouter();
  const { state } = useBudget();

  const gap = Math.round((series.spent - series.proposedNow) * 100) / 100;
  const over = gap > 0;
  const endGap = Math.round((series.projectedEnd - series.budget) * 100) / 100;

  // Categories spending ahead of their share of the line, biggest first.
  const ahead = state.categories
    .filter((c) => c.elasticity === 'elastic')
    .map((c) => {
      const expected = c.budget * window.budgetFraction * series.nowX;
      const spent = spentByCategory[c.id] ?? 0;
      return { category: c, spent, expected, diff: Math.round((spent - expected) * 100) / 100 };
    })
    .filter((x) => x.diff > 0)
    .sort((a, b) => b.diff - a.diff)
    .slice(0, 3);

  const helpful = state.recommendations.filter(
    (r) => r.status === 'open' && r.changes.some((ch) => ch.delta < 0),
  );

  return (
    <View style={styles.panel}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pill label="Proposed line" color={Colors.onPrimary} background={Colors.primary} />
        <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close">
          <Ionicons name="close" size={18} color={Colors.textMuted} />
        </Pressable>
      </Row>

      <Text style={styles.headline}>
        {over
          ? `You're ${formatMoney(gap)} above the line right now.`
          : gap === 0
            ? 'You are exactly on the line.'
            : `You're ${formatMoney(-gap)} under the line. Nice.`}
      </Text>
      <Muted>
        {over
          ? `At this pace you'd finish ${window.labelInSentence} about ${formatMoney(endGap)} over plan. Here's what would bring you back to it.`
          : `At this pace you'd finish ${window.labelInSentence} about ${formatMoney(-endGap)} under plan. That room could go toward a goal.`}
      </Muted>

      {over && ahead.length > 0 ? (
        <View style={{ gap: Spacing.xs }}>
          <Muted style={styles.subhead}>Where the difference is</Muted>
          {ahead.map(({ category, diff }) => (
            <Pressable
              key={category.id}
              onPress={() => router.push({ pathname: '/category/[id]', params: { id: category.id } })}
              style={styles.row}>
              <CategoryIcon category={category} size={28} />
              <Text style={styles.rowText}>{category.name}</Text>
              <Text style={styles.rowDiff}>{formatMoney(diff, { sign: true })} ahead</Text>
              <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} />
            </Pressable>
          ))}
        </View>
      ) : null}

      {over && helpful.length > 0 ? (
        <View style={{ gap: Spacing.xs }}>
          <Muted style={styles.subhead}>Suggestions that help</Muted>
          {helpful.map((r) => (
            <Pressable
              key={r.id}
              onPress={() => router.push({ pathname: '/recommendation/[id]', params: { id: r.id } })}
              style={styles.row}>
              <Ionicons name="bulb-outline" size={16} color={Colors.primary} />
              <Text style={[styles.rowText, { flex: 1 }]} numberOfLines={2}>
                {r.title}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} />
            </Pressable>
          ))}
        </View>
      ) : null}

      <Button
        label={over ? 'Rebalance in What-if' : 'Put the room toward a goal'}
        variant="secondary"
        onPress={() => router.push(over ? '/what-if' : '/goals')}
        style={{ paddingVertical: 8 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  headline: { fontSize: FontSize.md, ...font('600'), color: Colors.text, lineHeight: 22 },
  subhead: { ...font('600'), marginTop: Spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    paddingVertical: 12,
    paddingHorizontal: Spacing.md,
  },
  rowText: { fontSize: FontSize.sm, color: Colors.text, ...font('500') },
  rowDiff: { flex: 1, fontSize: FontSize.sm, color: Colors.approaching, ...font('600'), textAlign: 'right' },
});
