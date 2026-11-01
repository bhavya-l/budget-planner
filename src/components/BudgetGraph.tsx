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
 *  - solid line:  actual cumulative spending up to now
 *  - dotted line: where the current pace lands by the end of the period
 *  - dashed line: the *proposed* line — tap it to see suggestions that would
 *                 bring spending back onto it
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
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ');

  const last = series.actual[series.actual.length - 1];
  const overLine = series.spent > series.proposedNow;
  const actualColor = overLine ? Colors.approaching : Colors.onPace;
  const proposedColor = proposedActive ? Colors.primary : Colors.textMuted;

  // Horizontal guide at the budget level plus a mid line.
  const guides = [series.budget, series.budget / 2].filter((v) => v > 0 && v < series.yMax);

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
            {guides.map((g) => (
              <Line
                key={g}
                x1={pad.left}
                x2={width - pad.right}
                y1={py(g)}
                y2={py(g)}
                stroke={GRID}
                strokeWidth={1}
              />
            ))}
            {guides.map((g) => (
              <SvgText key={`l${g}`} x={pad.left - 6} y={py(g) + 4} fontSize={10} fontFamily={Fonts['500']} fill={Colors.textMuted} textAnchor="end">
                {formatMoney(Math.round(g))}
              </SvgText>
            ))}

            {/* x-axis labels */}
            <SvgText x={pad.left} y={height - 6} fontSize={10} fontFamily={Fonts['500']} fill={Colors.textMuted}>
              {window.axisStart}
            </SvgText>
            <SvgText x={width - pad.right} y={height - 6} fontSize={10} fontFamily={Fonts['500']} fill={Colors.textMuted} textAnchor="end">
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

            {/* proposed line (tappable on native; on web the legend chip is the tap target,
                since react-native-svg's onPress maps to responder props that the DOM rejects) */}
            <Path d={toPath(series.proposed)} stroke={proposedColor} strokeWidth={2} strokeDasharray="6 5" fill="none" />
            {onPressProposed && Platform.OS !== 'web' ? (
              <Path
                d={toPath(series.proposed)}
                stroke="transparent"
                strokeWidth={28}
                fill="none"
                onPress={onPressProposed}
              />
            ) : null}

            {/* projected (dotted) */}
            {series.nowX < 0.98 ? (
              <Path d={toPath(series.projected)} stroke={actualColor} strokeWidth={2} strokeDasharray="1 4" fill="none" opacity={0.7} />
            ) : null}

            {/* actual (solid) */}
            <Path d={toPath(series.actual)} stroke={actualColor} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
            <Circle cx={px(last.x)} cy={py(last.y)} r={4} fill={actualColor} />
          </Svg>
        ) : null}
      </View>

      <View style={styles.legend}>
        <LegendItem color={actualColor} label={`Spent ${formatMoney(series.spent)}`} />
        <Pressable onPress={onPressProposed} disabled={!onPressProposed} hitSlop={6}>
          <LegendItem color={proposedColor} dashed label={`Proposed ${formatMoney(series.budget)}`} underline={!!onPressProposed} />
        </Pressable>
      </View>
    </View>
  );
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
