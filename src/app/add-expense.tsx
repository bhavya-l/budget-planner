import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, Muted, Pill, Row, Screen } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';
import { describeConfidence, parseEntry } from '@/lib/categorize';
import { formatMoney } from '@/lib/format';
import { newId, useBudget } from '@/lib/store';

/**
 * Minimal-input expense entry (Figure 1).
 *
 * The user types one line. We extract the amount and a category guess, and
 * show the guess live. On save:
 *   - confidence >= threshold  -> save and return to the dashboard
 *   - confidence <  threshold  -> save as unconfirmed and open the review step
 * (Figure 2: manual vs. automated categorization gated by confidence.)
 */
export default function AddExpenseScreen() {
  const router = useRouter();
  const { state, dispatch, categoryById } = useBudget();
  const [text, setText] = useState('');

  const parsed = useMemo(() => parseEntry(text, state.categories), [text, state.categories]);
  const category = categoryById(parsed.categoryId);
  const threshold = state.settings.confidenceThreshold;
  const canSave = text.trim().length > 0 && parsed.amount !== null && parsed.amount > 0;
  const willAutoSave = parsed.confidence >= threshold;

  const save = () => {
    if (!canSave || parsed.amount === null) return;
    const id = newId('t');
    dispatch({
      type: 'ADD_TRANSACTION',
      transaction: {
        id,
        description: parsed.description || text.trim(),
        amount: parsed.amount,
        categoryId: parsed.categoryId,
        date: new Date().toISOString(),
        confidence: parsed.confidence,
        confirmed: willAutoSave,
      },
    });
    if (willAutoSave) {
      router.back();
    } else {
      router.replace({ pathname: '/review-expense', params: { id } });
    }
  };

  return (
    <Screen>
      <Muted>Describe it in one line. Include the amount.</Muted>
      <TextInput
        autoFocus
        value={text}
        onChangeText={setText}
        placeholder='e.g. "coffee at starbucks 5.40"'
        placeholderTextColor={Colors.textMuted}
        style={styles.input}
        returnKeyType="done"
        onSubmitEditing={save}
      />

      {/* Live preview of what the system understood */}
      <Card>
        <Muted>We read this as</Muted>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row>
            <Text style={styles.emoji}>{category?.emoji ?? '❓'}</Text>
            <Text style={styles.categoryName}>{category?.name ?? 'Unknown'}</Text>
          </Row>
          <Text style={styles.amount}>{parsed.amount !== null ? formatMoney(parsed.amount) : '—'}</Text>
        </Row>
        <Row>
          <Pill
            label={`${describeConfidence(parsed.confidence)} confidence`}
            color={willAutoSave ? Colors.onPace : Colors.approaching}
            background={willAutoSave ? Colors.onPaceSoft : Colors.approachingSoft}
          />
          {category?.recurring ? <Pill label="Recurring" /> : null}
        </Row>
        <Muted>
          {text.trim().length === 0
            ? 'Start typing to see a category guess.'
            : willAutoSave
              ? 'Looks clear — this will be saved automatically. You can still change it later.'
              : 'Not sure about this one. We will ask you to confirm the category.'}
        </Muted>
      </Card>

      <View style={{ flex: 1 }} />
      <Button label={willAutoSave ? 'Save' : 'Save & check category'} onPress={save} disabled={!canSave} />
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    fontSize: FontSize.lg,
    color: Colors.text,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.lg,
  },
  emoji: { fontSize: 22 },
  categoryName: { fontSize: FontSize.md, fontWeight: '600', color: Colors.text },
  amount: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.text },
});
