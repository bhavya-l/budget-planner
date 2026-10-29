import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Button, Card, Muted, Pill, Row, Screen, Spacer, Title } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { useBudget } from '@/lib/store';

/**
 * First-launch setup.
 *
 * Per the design, the system starts from the user's own settings and only
 * ramps up automation as confidence grows. So we ask for the bare minimum:
 * monthly income, one goal, and a quick look at the starting categories.
 */
export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { state, dispatch } = useBudget();
  const [step, setStep] = useState(0);
  const [income, setIncome] = useState(String(state.settings.monthlyIncome));
  const goal = state.goals[0];
  const [goalName, setGoalName] = useState(goal?.name ?? 'Emergency Fund');
  const [goalTarget, setGoalTarget] = useState(String(goal?.target ?? 1500));

  const finish = () => {
    dispatch({ type: 'UPDATE_SETTINGS', patch: { onboarded: true, monthlyIncome: Number(income) || 0 } });
    if (goal) {
      dispatch({
        type: 'UPDATE_GOAL',
        goalId: goal.id,
        patch: { name: goalName.trim() || 'My goal', target: Number(goalTarget) || 0 },
      });
    }
  };

  return (
    <Screen style={{ paddingTop: insets.top + Spacing.xl }}>
      <Muted>Step {step + 1} of 3</Muted>

      {step === 0 ? (
        <>
          <Title>Let's start with your numbers</Title>
          <Body>
            We'll start with what you tell us and get smarter as we learn your habits. You can change
            any of this later.
          </Body>
          <Spacer />
          <Card>
            <Muted>Monthly income (after tax)</Muted>
            <Row>
              <Text style={styles.currency}>$</Text>
              <TextInput
                value={income}
                onChangeText={setIncome}
                keyboardType="decimal-pad"
                style={styles.input}
                placeholder="0"
              />
            </Row>
          </Card>
          <Spacer />
          <Button label="Next" onPress={() => setStep(1)} />
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Title>What are you working toward?</Title>
          <Body>
            Suggestions are built around your goal, not a generic rulebook. One is enough to start.
          </Body>
          <Spacer />
          <Card>
            <Muted>Goal</Muted>
            <TextInput value={goalName} onChangeText={setGoalName} style={styles.input} />
            <Muted>Target amount</Muted>
            <Row>
              <Text style={styles.currency}>$</Text>
              <TextInput
                value={goalTarget}
                onChangeText={setGoalTarget}
                keyboardType="decimal-pad"
                style={styles.input}
              />
            </Row>
          </Card>
          <Spacer />
          <Row>
            <Button label="Back" variant="secondary" onPress={() => setStep(0)} style={{ flex: 1 }} />
            <Button label="Next" onPress={() => setStep(2)} style={{ flex: 2 }} />
          </Row>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Title>Your starting categories</Title>
          <Body>
            These are a starting point. As you log expenses the system will learn your own categories
            and which ones are flexible.
          </Body>
          <Spacer />
          <Card>
            {state.categories.map((c) => (
              <View key={c.id} style={styles.categoryRow}>
                <Text style={styles.emoji}>{c.emoji}</Text>
                <Text style={styles.categoryName}>{c.name}</Text>
                {c.elasticity === 'fixed' ? (
                  <Pill label="Fixed" color={Colors.fixed} background={Colors.fixedSoft} />
                ) : (
                  <Pill label="Flexible" color={Colors.elastic} background={Colors.elasticSoft} />
                )}
                <Text style={styles.categoryBudget}>{formatMoney(c.budget)}</Text>
              </View>
            ))}
          </Card>
          <Muted>You can adjust any planned amount later in What-if, from the graph.</Muted>
          <Spacer />
          <Row>
            <Button label="Back" variant="secondary" onPress={() => setStep(1)} style={{ flex: 1 }} />
            <Button label="Go to my budget" onPress={finish} style={{ flex: 2 }} />
          </Row>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  currency: { fontSize: FontSize.lg, color: Colors.textMuted },
  input: {
    flex: 1,
    fontSize: FontSize.lg,
    color: Colors.text,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
  },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6 },
  emoji: { fontSize: 18, width: 26 },
  categoryName: { flex: 1, fontSize: FontSize.md, color: Colors.text },
  categoryBudget: { fontSize: FontSize.sm, color: Colors.textMuted, width: 56, textAlign: 'right' },
});
