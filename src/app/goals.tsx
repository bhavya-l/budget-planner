import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';

import { Button, Card, Muted, ProgressBar, Row, Screen, SectionHeader } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { newId, useBudget } from '@/lib/store';
import { isGoalAmount } from '@/lib/goalValidation';

/**
 * Goals — forward-looking milestones.
 *
 * Instead of "you overspent", the app frames everything around "when will I
 * reach this?" and lets the user jump into What-if to speed it up.
 */
export default function GoalsScreen() {
  const router = useRouter();
  const { state, dispatch } = useBudget();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [error, setError] = useState('');

  const addGoal = () => {
    const t = Number(target);
    if (!name.trim()) { setError('Give your goal a name.'); return; }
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

  return (
    <Screen>
      <Muted>Suggestions are built around these. Add what matters to you.</Muted>

      {state.settings.monthlySavingsPlan ? <Card>
        <Text style={styles.goalName}>Monthly savings · {state.settings.monthlySavingsPlan.month}</Text>
        <Text style={styles.goalAmount}>{formatMoney(state.settings.monthlySavingsPlan.target)} target</Text>
        <Muted>Your setup reductions are included in category budgets. This target is a plan, not a record of money saved.</Muted>
        <Button label="Review budgets" variant="secondary" onPress={() => router.push('/what-if')} />
      </Card> : null}

      {state.goals.map((g) => {
        const ratio = g.target > 0 ? g.saved / g.target : 0;
        const remaining = Math.max(0, g.target - g.saved);
        const months = g.monthlyContribution > 0 ? Math.ceil(remaining / g.monthlyContribution) : null;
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
              {months !== null
                ? `Setting aside ${formatMoney(g.monthlyContribution)}/mo — about ${months} ${months === 1 ? 'month' : 'months'} to go.`
                : 'Nothing set aside yet. Use What-if to find room for it.'}
            </Muted>
            <Button
              label="Find room in What-if"
              variant="secondary"
              onPress={() => router.push('/what-if')}
              style={{ paddingVertical: 8 }}
            />
          </Card>
        );
      })}

      <SectionHeader title="New goal" />
      {adding ? (
        <Card>
          <TextInput
            value={name}
            onChangeText={value => { setName(value); setError(''); }}
            placeholder="e.g. Spring break trip"
            placeholderTextColor={Colors.textMuted}
            style={styles.input}
          />
          <TextInput
            value={target}
            onChangeText={value => { setTarget(value); setError(''); }}
            placeholder="Target amount"
            placeholderTextColor={Colors.textMuted}
            keyboardType="decimal-pad"
            style={styles.input}
          />
          {error ? <Text accessibilityRole="alert" style={{ color: Colors.text, ...font('500') }}>{error}</Text> : null}
          <Row>
            <Button label="Cancel" variant="secondary" onPress={() => { setAdding(false); setError(''); }} style={{ flex: 1 }} />
            <Button label="Add goal" onPress={addGoal} style={{ flex: 2 }} />
          </Row>
        </Card>
      ) : (
        <Button label="＋  Add a goal" variant="secondary" onPress={() => setAdding(true)} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  goalName: { fontSize: FontSize.lg, ...font('600'), color: Colors.text },
  goalAmount: { fontSize: FontSize.md, ...font('600'), color: Colors.text },
  of: { color: Colors.textMuted, ...font('400') },
  input: {
    fontSize: FontSize.md,
    color: Colors.text,
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
    padding: Spacing.md,
  },
});
