import { useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { Colors, FontSize, Fonts, Radius, Spacing, Tracking, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { PERIODS, type GraphPoint, type GraphSeries, type Period, type PeriodWindow } from '@/lib/graph';

/** Guide lines need a touch more contrast than the hairline token on a tinted card. */
const GRID = 'rgba(64,64,64,0.14)';

/**
 * Overall-budget line graph.
 *
 *  - solid line: cumulative spending (green under the limit, red above it)
 *  - horizontal dotted line: the period's budget ceiling
 *
 * Tap the budget line to open suggestions that would bring spending back under it.
 */
export function BudgetGraph({
  series,
  window,
  period,
  onPeriodChange,
  onPressProposed,
  proposedActive = false,
  height = 180,
}: {
  series: GraphSeries;
  window: PeriodWindow;
  period: Period;
  onPeriodChange?: (p: Period) => void;
  onPressProposed?: () => void;
  proposedActive?: boolean;
  height?: number;
}) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const pad = { top: 12, right: 12, bottom: 22, left: 44 };
  const innerW = Math.max(0, width - pad.left - pad.right);
  const innerH = Math.max(0, height - pad.top - pad.bottom);

  const px = (x: number) => pad.left + x * innerW;
  const py = (y: number) => pad.top + innerH - (y / series.yMax) * innerH;
  const toPath = (pts: GraphPoint[]) =>
    pts.length === 0
      ? ''
      : pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ');

  const last = series.actual[series.actual.length - 1];
  const overBudget = series.spent > series.budget;
  const tipColor = overBudget ? Colors.overBudget : Colors.onPace;
  const limitColor = proposedActive ? Colors.primary : Colors.textMuted;
  const { under, over } = splitAtLimit(series.actual, series.budget);

  const midGuide = series.budget / 2;
  const showMid = midGuide > 0 && midGuide < series.yMax;

  return (
    <View style={{ gap: Spacing.sm }}>
      {onPeriodChange ? (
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
      ) : null}

      <View onLayout={onLayout} style={{ height }}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {showMid ? (
              <Line
                x1={pad.left}
                x2={width - pad.right}
                y1={py(midGuide)}
                y2={py(midGuide)}
                stroke={GRID}
                strokeWidth={1}
              />
            ) : null}
            {showMid ? (
              <SvgText
                x={pad.left - 6}
                y={py(midGuide) + 4}
                fontSize={10}
                fontFamily={Fonts['500']}
                fill={Colors.textMuted}
                textAnchor="end">
                {formatMoney(Math.round(midGuide))}
              </SvgText>
            ) : null}

            <SvgText x={pad.left} y={height - 6} fontSize={10} fontFamily={Fonts['500']} fill={Colors.textMuted}>
              {window.axisStart}
            </SvgText>
            <SvgText
              x={width - pad.right}
              y={height - 6}
              fontSize={10}
              fontFamily={Fonts['500']}
              fill={Colors.textMuted}
              textAnchor="end">
              {window.axisEnd}
            </SvgText>

            {/* "now" marker */}
            <Line
              x1={px(series.nowX)}
              x2={px(series.nowX)}
              y1={pad.top}
              y2={pad.top + innerH}
              stroke={GRID}
              strokeWidth={1}
              strokeDasharray="2 3"
            />

            {/* Budget ceiling — horizontal dotted line */}
            <Line
              x1={pad.left}
              x2={width - pad.right}
              y1={py(series.budget)}
              y2={py(series.budget)}
              stroke={limitColor}
              strokeWidth={2}
              strokeDasharray="4 4"
            />
            <SvgText
              x={pad.left - 6}
              y={py(series.budget) + 4}
              fontSize={10}
              fontFamily={Fonts['500']}
              fill={limitColor}
              textAnchor="end">
              {formatMoney(Math.round(series.budget))}
            </SvgText>
            {onPressProposed && Platform.OS !== 'web' ? (
              <Line
                x1={pad.left}
                x2={width - pad.right}
                y1={py(series.budget)}
                y2={py(series.budget)}
                stroke="transparent"
                strokeWidth={28}
                onPress={onPressProposed}
              />
            ) : null}

            {/* Spending: green under the limit, red above it */}
            {under.length > 1 ? (
              <Path d={toPath(under)} stroke={Colors.onPace} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
            ) : null}
            {over.length > 1 ? (
              <Path d={toPath(over)} stroke={Colors.overBudget} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
            ) : null}
            <Circle cx={px(last.x)} cy={py(last.y)} r={4} fill={tipColor} />
          </Svg>
        ) : null}
      </View>

      <View style={styles.legend}>
        <LegendItem color={tipColor} label={`Spent ${formatMoney(series.spent)}`} />
        <Pressable onPress={onPressProposed} disabled={!onPressProposed} hitSlop={6}>
          <LegendItem
            color={limitColor}
            dashed
            label={`Budget ${formatMoney(Math.round(series.budget))}`}
            underline={!!onPressProposed}
          />
        </Pressable>
      </View>
    </View>
  );
}

/** Split a cumulative series where it crosses the budget ceiling. */
export function splitAtLimit(points: GraphPoint[], limit: number): { under: GraphPoint[]; over: GraphPoint[] } {
  const under: GraphPoint[] = [];
  const over: GraphPoint[] = [];
  if (points.length === 0) return { under, over };

  let prev = points[0];
  (prev.y > limit ? over : under).push(prev);

  for (let i = 1; i < points.length; i++) {
    const curr = points[i];
    const prevOver = prev.y > limit;
    const currOver = curr.y > limit;

    if (prevOver === currOver) {
      (currOver ? over : under).push(curr);
    } else if (curr.y === prev.y) {
      // Flat segment exactly on the limit — keep it with the under side.
      under.push(curr);
    } else {
      const t = (limit - prev.y) / (curr.y - prev.y);
      const cross: GraphPoint = {
        x: prev.x + t * (curr.x - prev.x),
        y: limit,
      };
      if (!prevOver) {
        under.push(cross);
        over.push(cross, curr);
      } else {
        over.push(cross);
        under.push(cross, curr);
      }
    }
    prev = curr;
  }

  return { under, over };
}

function LegendItem({
  color,
  label,
  dashed,
  underline,
}: {
  color: string;
  label: string;
  dashed?: boolean;
  underline?: boolean;
}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, { borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }]} />
      <Text style={[styles.legendLabel, underline && { textDecorationLine: 'underline' }]}>{label}</Text>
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
  swatch: { width: 18, height: 0, borderTopWidth: 2 },
  legendLabel: { ...font('500'), fontSize: FontSize.xs, color: Colors.textMuted, letterSpacing: Tracking.ui },
});
