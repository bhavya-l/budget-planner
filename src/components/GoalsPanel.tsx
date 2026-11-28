import { CategoryIcon } from '@/components/CategoryIcon';
import { Button, Card, Divider, Muted, ProgressBar, Row, SectionHeader } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, font } from '@/constants/theme';
import { currentMonthKey, formatMoney } from '@/lib/format';
import { isGoalAmount } from '@/lib/goalValidation';
import { newId, useBudget } from '@/lib/store';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

/**
 * Monthly savings plan, savings-by-category, and personal goals.
 *
 * Category rows emphasize money kept under each budget (this month's savings
 * from that category), not spend tracking — Overview covers spending graphs.
 */
export function GoalsPanel({ compact = false }: { compact?: boolean }) {
  const { state, dispatch, spentByCategory } = useBudget();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [error, setError] = useState('');
  const [logGoalId, setLogGoalId] = useState<string | null>(null);
  const [logAmount, setLogAmount] = useState('');
  const [logError, setLogError] = useState('');

  const income = state.settings.monthlyIncome;
  const plan = state.settings.monthlySavingsPlan;
  const monthKey = currentMonthKey();
  const totalSpent = Object.values(spentByCategory).reduce((a, b) => a + b, 0);

  const monthly = useMemo(() => {
    if (!plan) return null;
    const leftover = Math.max(0, income - totalSpent);
    const targetAmount = plan.target;
    const ratio = targetAmount > 0 ? Math.min(1, leftover / targetAmount) : leftover > 0 ? 1 : 0;
    const shortfall = Math.max(0, targetAmount - leftover);
    const onTrack = leftover >= targetAmount;
    return {
      leftover,
      target: targetAmount,
      ratio,
      shortfall,
      onTrack,
      label: plan.mode === 'percent' ? `${plan.value}% of income` : 'Dollar target',
    };
  }, [plan, income, totalSpent]);

  const categoryRows = useMemo(() => {
    return state.categories
      .map((category) => {
        const spent = spentByCategory[category.id] ?? 0;
        const budget = category.budget;
        const saved = Math.max(0, Math.round((budget - spent) * 100) / 100);
        const overspend = Math.max(0, Math.round((spent - budget) * 100) / 100);
        const planned = plan?.overrides?.[category.id] ?? 0;
        // Progress toward the planned cut when set; otherwise share of budget still unspent.
        const goal = planned > 0 ? planned : budget;
        const progress = overspend > 0 ? 0 : goal > 0 ? Math.min(1, saved / goal) : saved > 0 ? 1 : 0;
        return { category, spent, budget, saved, overspend, planned, progress };
      })
      .sort((a, b) => b.saved - a.saved || a.overspend - b.overspend || a.category.name.localeCompare(b.category.name));
  }, [state.categories, spentByCategory, plan]);

  const addGoal = () => {
    const t = Number(target);
    if (!name.trim()) {
      setError('Give your goal a name.');
      return;
    }
    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(target.trim()) || !isGoalAmount(t) || t <= 0) {
      setError('Enter a target greater than $0, with up to two decimal places and no more than $1 trillion.');
      return;
    }
    setError('');
    dispatch({
      type: 'ADD_GOAL',
      goal: { id: newId('g'), name: name.trim(), target: t, saved: 0, monthlyContribution: 0 },
    });
    setName('');
    setTarget('');
    setAdding(false);
  };

  const logTowardGoal = (goalId: string) => {
    const amount = Number(logAmount);
    const goal = state.goals.find((g) => g.id === goalId);
    if (!goal) return;
    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(logAmount.trim()) || !isGoalAmount(amount) || amount <= 0) {
      setLogError('Enter an amount greater than $0.');
      return;
    }
    setLogError('');
    dispatch({
      type: 'UPDATE_GOAL',
      goalId,
      patch: { saved: Math.min(goal.target, Math.round((goal.saved + amount) * 100) / 100) },
    });
    setLogGoalId(null);
    setLogAmount('');
  };

  return (
    <View style={{ gap: Spacing.lg }}>
      {!compact ? (
        <Muted>
          Track the monthly amount you want to keep, see how each category is doing, then personal
          milestones like a trip.
        </Muted>
      ) : null}

      <View style={{ gap: Spacing.sm }}>
        <SectionHeader title="Monthly savings" />
        {monthly && plan ? (
          <Card>
            <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={styles.goalName}>
                {plan.month === monthKey ? 'This month' : `Plan · ${plan.month}`}
              </Text>
              <Text style={[styles.status, { color: monthly.onTrack ? Colors.onPace : Colors.approaching }]}>
                {monthly.onTrack ? 'On track' : 'Behind'}
              </Text>
            </Row>
            <Text style={styles.goalAmount}>
              {formatMoney(monthly.leftover)} <Text style={styles.of}>/ {formatMoney(monthly.target)}</Text>
            </Text>
            <ProgressBar value={monthly.ratio} color={monthly.onTrack ? Colors.onPace : Colors.approaching} height={10} />
            <Muted>
              {monthly.label}
              {income > 0 ? ` · income ${formatMoney(income)}` : ''}. Leftover after this month’s
              spending counts toward the target.
            </Muted>
            {!monthly.onTrack ? (
              <Muted>About {formatMoney(monthly.shortfall)} more to leave unspent to hit the plan.</Muted>
            ) : (
              <Muted>You’ve left enough unspent to cover this month’s savings target.</Muted>
            )}
          </Card>
        ) : (
          <Card>
            <Text style={styles.goalName}>No monthly savings target</Text>
            <Muted>
              Set one during setup so category budgets reflect how much you want to keep each month.
            </Muted>
          </Card>
        )}
      </View>

      <View style={{ gap: Spacing.sm }}>
        <SectionHeader title="Savings by category" />
        <Muted>Money still under each category budget this month — what you’re keeping from that slice of the plan.</Muted>
        <Card style={{ gap: 0 }}>
          {categoryRows.length === 0 ? (
            <Muted>No categories yet.</Muted>
          ) : (
            categoryRows.map((row, i) => {
              const over = row.overspend > 0;
              const color = over ? Colors.overBudget : Colors.onPace;
              return (
                <View key={row.category.id}>
                  {i > 0 ? <Divider /> : null}
                  <View style={styles.categoryRow}>
                    <CategoryIcon category={row.category} size={32} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                        <Text style={styles.categoryName}>{row.category.name}</Text>
                        <Text style={[styles.goalAmount, { color }]}>
                          {over ? `−${formatMoney(row.overspend)}` : formatMoney(row.saved)}
                          <Text style={styles.of}>{over ? ' over' : ' saved'}</Text>
                        </Text>
                      </Row>
                      <ProgressBar value={row.progress} color={color} height={6} />
                      <Muted>
                        {row.planned > 0
                          ? over
                            ? `Needed ${formatMoney(row.planned)} toward savings · spent ${formatMoney(row.spent)} of ${formatMoney(row.budget)}`
                            : `${formatMoney(row.saved)} of ${formatMoney(row.planned)} planned savings · spent ${formatMoney(row.spent)}`
                          : over
                            ? `Spent ${formatMoney(row.spent)} of ${formatMoney(row.budget)} budget`
                            : `${formatMoney(row.saved)} still unspent of ${formatMoney(row.budget)}`}
                      </Muted>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </Card>
      </View>

      <View style={{ gap: Spacing.sm }}>
        <SectionHeader title="Personal goals" />
        {state.goals.length === 0 && !adding ? (
          <Card>
            <Text style={styles.goalName}>Nothing saved for yet</Text>
            <Muted>
              Add a trip, emergency fund, or another milestone. Progress is separate from monthly
              budget limits.
            </Muted>
          </Card>
        ) : null}

        {state.goals.map((g) => {
          const ratio = g.target > 0 ? g.saved / g.target : 0;
          const remaining = Math.max(0, g.target - g.saved);
          const months = g.monthlyContribution > 0 ? Math.ceil(remaining / g.monthlyContribution) : null;
          const logging = logGoalId === g.id;
          return (
            <Card key={g.id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={styles.goalName}>{g.name}</Text>
                <Text style={styles.goalAmount}>
                  {formatMoney(g.saved)} <Text style={styles.of}>/ {formatMoney(g.target)}</Text>
                </Text>
              </Row>
              <ProgressBar value={ratio} color={Colors.onPace} height={10} />
              <Muted>
                {remaining <= 0
                  ? 'Reached — nice work.'
                  : months !== null
                    ? `Setting aside ${formatMoney(g.monthlyContribution)}/mo — about ${months} ${months === 1 ? 'month' : 'months'} to go.`
                    : `${formatMoney(remaining)} still to go. Log progress as you set money aside.`}
              </Muted>
              {logging ? (
                <View style={{ gap: Spacing.sm }}>
                  <TextInput
                    value={logAmount}
                    onChangeText={(value) => {
                      setLogAmount(value);
                      setLogError('');
                    }}
                    placeholder="Amount saved"
                    placeholderTextColor={Colors.textMuted}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                  {logError ? (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {logError}
                    </Text>
                  ) : null}
                  <Row>
                    <Button
                      label="Cancel"
                      variant="secondary"
                      onPress={() => {
                        setLogGoalId(null);
                        setLogAmount('');
                        setLogError('');
                      }}
                      style={{ flex: 1 }}
                    />
                    <Button label="Add to progress" onPress={() => logTowardGoal(g.id)} style={{ flex: 2 }} />
                  </Row>
                </View>
              ) : (
                <Button
                  label="Log savings"
                  variant="secondary"
                  onPress={() => {
                    setLogGoalId(g.id);
                    setLogAmount('');
                    setLogError('');
                  }}
                  style={{ paddingVertical: 8 }}
                />
              )}
            </Card>
          );
        })}

        {adding ? (
          <Card>
            <TextInput
              value={name}
              onChangeText={(value) => {
                setName(value);
                setError('');
              }}
              placeholder="e.g. Summer trip"
              placeholderTextColor={Colors.textMuted}
              style={styles.input}
            />
            <TextInput
              value={target}
              onChangeText={(value) => {
                setTarget(value);
                setError('');
              }}
              placeholder="Target amount"
              placeholderTextColor={Colors.textMuted}
              keyboardType="decimal-pad"
              style={styles.input}
            />
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}
            <Row>
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => {
                  setAdding(false);
                  setError('');
                }}
                style={{ flex: 1 }}
              />
              <Button label="Add goal" onPress={addGoal} style={{ flex: 2 }} />
            </Row>
          </Card>
        ) : (
          <Button label="＋  Add a personal goal" variant="secondary" onPress={() => setAdding(true)} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  goalName: { fontSize: FontSize.lg, ...font('600'), color: Colors.text },
  goalAmount: { fontSize: FontSize.md, ...font('600'), color: Colors.text },
  categoryName: { fontSize: FontSize.md, ...font('500'), color: Colors.text, flexShrink: 1 },
  of: { color: Colors.textMuted, ...font('400') },
  status: { fontSize: FontSize.sm, ...font('600') },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  input: {
    fontSize: FontSize.md,
    color: Colors.text,
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
    padding: Spacing.md,
  },
  error: { color: Colors.text, ...font('500') },
});
