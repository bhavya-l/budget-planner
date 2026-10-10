import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Muted, ProgressBar, Row, Screen, SectionHeader, Title } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { newId, useBudget } from '@/lib/store';

/**
 * Goals — forward-looking milestones.
 *
 * Instead of "you overspent", the app frames everything around "when will I
 * reach this?" and lets the user jump into What-if to speed it up.
 */
export default function GoalsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { state, dispatch } = useBudget();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');

  const addGoal = () => {
    const t = Number(target);
    if (!name.trim() || !t) return;
    dispatch({
      type: 'ADD_GOAL',
      goal: { id: newId('g'), name: name.trim(), target: t, saved: 0, monthlyContribution: 0 },
    });
    setName('');
    setTarget('');
    setAdding(false);
  };

  return (
    <Screen style={{ paddingTop: insets.top + Spacing.md }}>
      <Title>Goals</Title>
      <Muted>Suggestions are built around these. Add what matters to you.</Muted>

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
            onChangeText={setName}
            placeholder="e.g. Spring break trip"
            placeholderTextColor={Colors.textMuted}
            style={styles.input}
          />
          <TextInput
            value={target}
            onChangeText={setTarget}
            placeholder="Target amount"
            placeholderTextColor={Colors.textMuted}
            keyboardType="decimal-pad"
            style={styles.input}
          />
          <Row>
            <Button label="Cancel" variant="secondary" onPress={() => setAdding(false)} style={{ flex: 1 }} />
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
  goalName: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.text },
  goalAmount: { fontSize: FontSize.md, fontWeight: '600', color: Colors.text },
  of: { color: Colors.textMuted, fontWeight: '400' },
  input: {
    fontSize: FontSize.md,
    color: Colors.text,
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
    padding: Spacing.md,
  },
});
