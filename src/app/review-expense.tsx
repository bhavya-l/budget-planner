import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, Muted, Pill, Row, Screen } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';
import { describeConfidence } from '@/lib/categorize';
import { formatMoney } from '@/lib/format';
import { useBudget } from '@/lib/store';

/**
 * Review / correct an inferred category.
 *
 * Reached when the categorizer's confidence was below the user's threshold,
 * or from the dashboard banner when any unconfirmed expenses exist. Each
 * correction is a learning signal for the system (per the design section).
 */
export default function ReviewExpenseScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const { state, dispatch, categoryById } = useBudget();

  const pending = state.transactions.filter((t) => !t.confirmed);
  const current =
    (params.id ? state.transactions.find((t) => t.id === params.id && !t.confirmed) : undefined) ??
    pending[0];

  if (!current) {
    return (
      <Screen>
        <Card>
          <Body>All caught up — nothing needs a category check.</Body>
        </Card>
        <Button label="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  const guessed = categoryById(current.categoryId);
  const remainingAfter = pending.filter((t) => t.id !== current.id).length;

  const confirm = (categoryId: string) => {
    dispatch({ type: 'SET_TRANSACTION_CATEGORY', transactionId: current.id, categoryId });
    if (remainingAfter === 0) {
      router.back();
    } else {
      // Stay on this screen; the next pending transaction will render.
      router.setParams({ id: '' });
    }
  };

  return (
    <Screen>
      <Card>
        <Muted>Expense</Muted>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={styles.description}>{current.description}</Text>
          <Text style={styles.amount}>{formatMoney(current.amount)}</Text>
        </Row>
        <Row>
          <Muted>Our guess:</Muted>
          <Text style={styles.guess}>
            {guessed?.emoji} {guessed?.name}
          </Text>
          <Pill
            label={`${describeConfidence(current.confidence)} confidence`}
            color={Colors.approaching}
            background={Colors.approachingSoft}
          />
        </Row>
      </Card>

      <Button label={`Yes, it's ${guessed?.name ?? 'this'}`} onPress={() => confirm(current.categoryId)} />

      <Muted style={{ marginTop: Spacing.sm }}>Or pick the right category:</Muted>
      <View style={styles.grid}>
        {state.categories
          .filter((c) => c.id !== current.categoryId)
          .map((c) => (
            <Pressable
              key={c.id}
              onPress={() => confirm(c.id)}
              style={({ pressed }) => [styles.chip, pressed && { opacity: 0.6 }]}>
              <Text style={styles.chipEmoji}>{c.emoji}</Text>
              <Text style={styles.chipLabel}>{c.name}</Text>
            </Pressable>
          ))}
      </View>

      <Muted style={{ textAlign: 'center', marginTop: Spacing.md }}>
        Your corrections help the system learn your categories.
        {remainingAfter > 0 ? ` ${remainingAfter} more to check.` : ''}
      </Muted>
      <Button label="Later" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  description: { fontSize: FontSize.lg, fontWeight: '600', color: Colors.text, flex: 1 },
  amount: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.text },
  guess: { fontSize: FontSize.md, color: Colors.text, fontWeight: '500' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.pill,
  },
  chipEmoji: { fontSize: 16 },
  chipLabel: { fontSize: FontSize.sm, color: Colors.text, fontWeight: '500' },
});
