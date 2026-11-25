import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { buildSeries, periodWindow, spentByCategoryInWindow, type Period } from '@/lib/graph';
import { useBudget } from '@/lib/store';

import { BudgetGraph } from './BudgetGraph';
import { ProposedLinePanel } from './ProposedLinePanel';

/** Series + window for a period, derived from the shared store. */
export function useBudgetSeries(period: Period) {
  const { state, totalBudget } = useBudget();
  return useMemo(() => {
    const now = new Date();
    const window = periodWindow(period, now);
    const series = buildSeries(state.transactions, totalBudget, window, now);
    const spentByCategory = spentByCategoryInWindow(state.transactions, window, now);
    return { window, series, spentByCategory };
  }, [period, state.transactions, totalBudget]);
}

/**
 * The overall-budget graph with its period toggle. Tapping the horizontal
 * budget line opens suggestions. Used on home and the graph detail screen.
 */
export function OverallGraph({
  period,
  onPeriodChange,
  height,
}: {
  period: Period;
  onPeriodChange: (p: Period) => void;
  height?: number;
}) {
  const { window, series, spentByCategory } = useBudgetSeries(period);
  const [showProposed, setShowProposed] = useState(false);

  return (
    <View style={{ gap: Spacing.md }}>
      <BudgetGraph
        series={series}
        window={window}
        period={period}
        onPeriodChange={onPeriodChange}
        onPressProposed={() => setShowProposed((v) => !v)}
        proposedActive={showProposed}
        height={height}
      />
      {showProposed ? (
        <ProposedLinePanel
          series={series}
          window={window}
          spentByCategory={spentByCategory}
          onClose={() => setShowProposed(false)}
        />
      ) : null}
    </View>
  );
}
