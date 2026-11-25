import { useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';

import { Colors, FontSize, Fonts, Radius, Spacing, Tracking, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { PERIODS, type Period } from '@/lib/graph';
import { useBudget } from '@/lib/store';
import type { Category } from '@/lib/types';

import { useBudgetSeries } from './OverallGraph';

const GRID = 'rgba(64,64,64,0.14)';
const SLOT = 52;
const BAR_W = 28;

/**
 * Budget-per-category bar chart.
 *
 * Each category shows:
 *  - solid fill: spending (green under the limit, red above it)
 *  - dotted outline: that category's budget for the selected period
 */
export function CategoryBudgetGraph({
  period,
  onPeriodChange,
  height = 280,
}: {
  period: Period;
  onPeriodChange: (p: Period) => void;
  height?: number;
}) {
  const { state } = useBudget();
  const { window, spentByCategory } = useBudgetSeries(period);
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const rows = useMemo(
    () =>
      state.categories
        .map((category) => {
          const budget = category.budget * window.budgetFraction;
          const spent = spentByCategory[category.id] ?? 0;
          return { category, budget, spent };
        })
        .sort((a, b) => b.spent - a.spent || b.budget - a.budget),
    [state.categories, window.budgetFraction, spentByCategory],
  );

  const yMax = Math.max(1, ...rows.map((r) => Math.max(r.spent, r.budget))) * 1.1;
  const pad = { top: 12, right: 12, bottom: 40, left: 44 };
  const innerH = Math.max(0, height - pad.top - pad.bottom);
  const chartW = Math.max(width, pad.left + pad.right + rows.length * SLOT);
  const py = (y: number) => pad.top + innerH - (y / yMax) * innerH;
  const guides = [yMax / 2, yMax].filter((v) => v > 0);

  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={styles.toggle}>
        {PERIODS.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => onPeriodChange(p.id)}
            style={[styles.toggleItem, period === p.id && styles.toggleItemActive]}>
            <Text style={[styles.toggleLabel, period === p.id && styles.toggleLabelActive]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View onLayout={onLayout} style={{ height }}>
        {width > 0 && rows.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={rows.length * SLOT + pad.left > width}>
            <Svg width={chartW} height={height}>
              {guides.map((g) => (
                <Line
                  key={g}
                  x1={pad.left}
                  x2={chartW - pad.right}
                  y1={py(g)}
                  y2={py(g)}
                  stroke={GRID}
                  strokeWidth={1}
                />
              ))}
              {guides.map((g) => (
                <SvgText
                  key={`l${g}`}
                  x={pad.left - 6}
                  y={py(g) + 4}
                  fontSize={10}
                  fontFamily={Fonts['500']}
                  fill={Colors.textMuted}
                  textAnchor="end">
                  {formatMoney(Math.round(g))}
                </SvgText>
              ))}

              {rows.map((row, i) => {
                const cx = pad.left + i * SLOT + SLOT / 2;
                const x = cx - BAR_W / 2;
                const under = Math.min(row.spent, row.budget);
                const over = Math.max(0, row.spent - row.budget);
                const y0 = py(0);
                const yBudget = py(row.budget);
                const yUnderTop = py(under);
                const ySpentTop = py(row.spent);

                return (
                  <CategoryBar
                    key={row.category.id}
                    x={x}
                    barW={BAR_W}
                    cx={cx}
                    y0={y0}
                    yBudget={yBudget}
                    yUnderTop={yUnderTop}
                    ySpentTop={ySpentTop}
                    under={under}
                    over={over}
                    label={shortName(row.category)}
                    labelY={height - 12}
                  />
                );
              })}
            </Svg>
          </ScrollView>
        ) : width > 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No categories yet.</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.legend}>
        <LegendItem color={Colors.onPace} label="Spending" />
        <LegendItem color={Colors.overBudget} label="Over budget" />
        <LegendItem color={Colors.textMuted} dashed label="Category limit" />
      </View>
    </View>
  );
}

function CategoryBar({
  x,
  barW,
  cx,
  y0,
  yBudget,
  yUnderTop,
  ySpentTop,
  under,
  over,
  label,
  labelY,
}: {
  x: number;
  barW: number;
  cx: number;
  y0: number;
  yBudget: number;
  yUnderTop: number;
  ySpentTop: number;
  under: number;
  over: number;
  label: string;
  labelY: number;
}) {
  return (
    <G>
      {under > 0 ? (
        <Rect x={x} y={yUnderTop} width={barW} height={Math.max(0, y0 - yUnderTop)} fill={Colors.onPace} rx={4} />
      ) : null}
      {over > 0 ? (
        <Rect
          x={x}
          y={ySpentTop}
          width={barW}
          height={Math.max(0, yBudget - ySpentTop)}
          fill={Colors.overBudget}
          rx={4}
        />
      ) : null}
      <Rect
        x={x}
        y={yBudget}
        width={barW}
        height={Math.max(0, y0 - yBudget)}
        fill="none"
        stroke={Colors.textMuted}
        strokeWidth={1.5}
        strokeDasharray="3 3"
        rx={4}
      />
      <SvgText x={cx} y={labelY} fontSize={9} fontFamily={Fonts['500']} fill={Colors.textMuted} textAnchor="middle">
        {label}
      </SvgText>
    </G>
  );
}

function shortName(category: Category): string {
  const name = category.name.trim();
  if (name.length <= 8) return name;
  return `${name.slice(0, 7)}…`;
}

function LegendItem({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View
        style={[
          dashed ? styles.swatchDash : styles.swatchFill,
          dashed ? { borderColor: color } : { backgroundColor: color },
        ]}
      />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceStrong,
    borderRadius: Radius.pill,
    padding: 3,
    alignSelf: 'flex-start',
  },
  toggleItem: { paddingVertical: 7, paddingHorizontal: 16, borderRadius: Radius.pill },
  toggleItemActive: { backgroundColor: Colors.background },
  toggleLabel: { fontSize: FontSize.sm, color: Colors.textMuted, ...font('500'), letterSpacing: Tracking.ui },
  toggleLabelActive: { color: Colors.text, ...font('600') },
  legend: { flexDirection: 'row', gap: Spacing.lg, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatchFill: { width: 10, height: 10, borderRadius: 2 },
  swatchDash: { width: 14, height: 10, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 2 },
  legendLabel: { ...font('500'), fontSize: FontSize.xs, color: Colors.textMuted, letterSpacing: Tracking.ui },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...font('500'), fontSize: FontSize.sm, color: Colors.textMuted },
});
