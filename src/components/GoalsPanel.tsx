import { Button, Card, Muted, ProgressBar, Row, SectionHeader } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, font } from '@/constants/theme';
import { currentMonthKey, formatMoney } from '@/lib/format';
import { isGoalAmount } from '@/lib/goalValidation';
import { newId, useBudget } from '@/lib/store';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

/**
 * Monthly savings plan + personal goals.
 *
 * The monthly target from setup is a plan baked into category budgets.
 * Personal goals are separate milestones the user funds over time.
 */
export function GoalsPanel({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const { state, dispatch, totalSpent } = useBudget();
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

  const monthly = useMemo(() => {
    if (!plan) return null;
    const leftover = Math.max(0, income - totalSpent);
    const target = plan.target;
    const ratio = target > 0 ? Math.min(1, leftover / target) : leftover > 0 ? 1 : 0;
    const shortfall = Math.max(0, target - leftover);
    const onTrack = leftover >= target;
    return { leftover, target, ratio, shortfall, onTrack, label: plan.mode === 'percent' ? `${plan.value}% of income` : 'Dollar target' };
  }, [plan, income, totalSpent]);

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
          Track the monthly amount you want to keep, then personal milestones like a trip. Category
          budgets already reflect your savings plan from setup.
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
              <Muted>
                About {formatMoney(monthly.shortfall)} more to leave unspent to hit the plan.
              </Muted>
            ) : (
              <Muted>You’ve left enough unspent to cover this month’s savings target.</Muted>
            )}
            <Button
              label="Adjust budgets in What-if"
              variant="secondary"
              onPress={() => router.push('/what-if')}
              style={{ paddingVertical: 8 }}
            />
          </Card>
        ) : (
          <Card>
            <Text style={styles.goalName}>No monthly savings target</Text>
            <Muted>
              Set one during setup, or trim category budgets in What-if so you keep more of your
              income each month.
            </Muted>
            <Button
              label="Open What-if"
              variant="secondary"
              onPress={() => router.push('/what-if')}
              style={{ paddingVertical: 8 }}
            />
          </Card>
        )}
      </View>

      <View style={{ gap: Spacing.sm }}>
        <SectionHeader title="Personal goals" />
        {state.goals.length === 0 && !adding ? (
          <Card>
            <Text style={styles.goalName}>Nothing saved for yet</Text>
            <Muted>Add a trip, emergency fund, or another milestone. Progress is separate from monthly budget limits.</Muted>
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
                    : `${formatMoney(remaining)} still to go. Log progress or free up room in What-if.`}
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
                <Row>
                  <Button
                    label="Log savings"
                    variant="secondary"
                    onPress={() => {
                      setLogGoalId(g.id);
                      setLogAmount('');
                      setLogError('');
                    }}
                    style={{ flex: 1, paddingVertical: 8 }}
                  />
                  <Button
                    label="Find room"
                    variant="secondary"
                    onPress={() => router.push('/what-if')}
                    style={{ flex: 1, paddingVertical: 8 }}
                  />
                </Row>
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
  of: { color: Colors.textMuted, ...font('400') },
  status: { fontSize: FontSize.sm, ...font('600') },
  input: {
    fontSize: FontSize.md,
    color: Colors.text,
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
    padding: Spacing.md,
  },
  error: { color: Colors.text, ...font('500') },
});
