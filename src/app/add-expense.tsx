import { useRouter } from 'expo-router';
import type React from 'react';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { CategoryIcon } from '@/components/CategoryIcon';
import { CategorySuggestions } from '@/components/CategorySuggestions';
import { Button, Muted, Row, Screen } from '@/components/ui';
import { Colors, ControlHeight, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';
import { applyClassifierRanking, rankCategories } from '@/lib/categoryRanking';
import { formatMoney } from '@/lib/format';
import { classifyPurchase, type CategoryConfidence } from '@/lib/purchaseClassification';
import { newId, useBudget } from '@/lib/store';

/** Wait for a pause in typing before asking the classification backend. */
const CLASSIFIER_DEBOUNCE_MS = 600;

/**
 * Add an entry: amount and name. The category is not typed or picked from a
 * menu; once both fields are filled the screen lists suggested categories,
 * best match first, and re-ranks them as the user types.
 *
 * Ranking is done on the device (`lib/categoryRanking.ts`) so it is instant
 * and works offline. When a classification backend is configured
 * (EXPO_PUBLIC_CLASSIFICATION_URL) its answer refines the ranking once the
 * user pauses typing.
 *
 * A best match at or above the confidence threshold in Settings is selected
 * automatically; otherwise the user taps the one that fits.
 */
export default function AddExpenseScreen() {
  const router = useRouter();
  const { state, dispatch, categoryById } = useBudget();

  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  /** The category the user tapped. null means "go with the suggestion". */
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsedAmount = parseAmount(amount);
  const trimmedName = name.trim();
  const ready = parsedAmount !== null && parsedAmount > 0 && trimmedName.length > 0;

  const local = rankCategories(trimmedName, parsedAmount, state.categories, state.transactions);
  const classifier = useClassifier(ready ? `${trimmedName} (${formatMoney(parsedAmount)})` : null);
  const suggestions = classifier.ranked ? applyClassifierRanking(local.ranked, classifier.ranked) : local.ranked;
  const fromClassifier = suggestions !== local.ranked;

  const best = suggestions.at(0);
  const confident = !!best && best.match >= state.settings.confidenceThreshold;
  const selectedId = ready ? (picked ?? (confident ? best.category.id : null)) : null;
  const selected = selectedId ? categoryById(selectedId) : undefined;

  let note: string;
  if (classifier.failed) note = 'Couldn’t reach the classifier, so these are matched on this device.';
  else if (!local.hasNameMatch && !fromClassifier) {
    note = 'Nothing in the name matched a category yet. These are ordered by the amount and what you use most.';
  } else if (selected && !picked) note = `${selected.name} is selected because it’s a strong match. Tap another if it fits better.`;
  else if (!selected) note = 'Tap the category that fits best.';
  else note = '';

  const save = () => {
    if (parsedAmount === null || parsedAmount <= 0) {
      setError('Enter an amount greater than $0.');
      return;
    }
    if (!trimmedName) {
      setError('Give the entry a name.');
      return;
    }
    if (!selectedId) {
      setError('Tap one of the suggested categories.');
      return;
    }
    dispatch({
      type: 'UPSERT_TRANSACTION',
      transaction: {
        id: newId('t'),
        description: trimmedName,
        amount: parsedAmount,
        categoryId: selectedId,
        date: new Date().toISOString(),
        // A tapped category is certain; an accepted suggestion keeps its match strength.
        confidence: picked ? 1 : (best?.match ?? 1),
        confirmed: true,
      },
    });
    router.back();
  };

  return (
    <Screen>
      <Field label="Amount">
        <Row style={styles.input}>
          <Text style={styles.currency}>$</Text>
          <TextInput
            autoFocus
            accessibilityLabel="Amount"
            value={amount}
            onChangeText={(v) => {
              setAmount(v);
              setError(null);
            }}
            placeholder="0.00"
            placeholderTextColor={Colors.textTertiary}
            keyboardType="decimal-pad"
            style={[styles.inlineInput, styles.amountText]}
          />
        </Row>
      </Field>

      <Field label="Name">
        <TextInput
          accessibilityLabel="Entry name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            setError(null);
          }}
          placeholder="e.g. Coffee with Sam"
          placeholderTextColor={Colors.textTertiary}
          style={[styles.input, styles.textInput]}
          returnKeyType="done"
        />
      </Field>

      <Field
        label="Suggested categories"
        trailing={ready ? <Muted>{classifier.loading ? 'Updating…' : 'Best match first'}</Muted> : undefined}>
        {ready ? (
          <>
            <CategorySuggestions
              suggestions={suggestions}
              selectedId={selectedId}
              highlightBest={local.hasNameMatch || fromClassifier}
              onSelect={(id) => {
                setPicked(id);
                setError(null);
              }}
            />
            {note ? <Muted>{note}</Muted> : null}
          </>
        ) : (
          <View style={styles.placeholder}>
            <Muted>Enter an amount and a name. Suggested categories appear here and update as you type.</Muted>
          </View>
        )}
      </Field>

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <View style={{ flex: 1 }} />

      {ready && selected ? (
        <Row style={{ justifyContent: 'center' }}>
          <CategoryIcon category={selected} size={24} />
          <Muted style={{ textAlign: 'center', flexShrink: 1 }}>
            {formatMoney(parsedAmount)} · {trimmedName} · {selected.name}
          </Muted>
        </Row>
      ) : null}
      <Button label="Save entry" onPress={save} disabled={!ready || !selectedId} />
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

/**
 * Asks the classification backend about `query` after a pause in typing.
 * Disabled (and silent) when no backend is configured.
 */
function useClassifier(query: string | null) {
  const endpoint = process.env.EXPO_PUBLIC_CLASSIFICATION_URL;
  const enabled = !!endpoint?.trim();
  const [answer, setAnswer] = useState<{ query: string; ranked: CategoryConfidence[] | null } | null>(null);

  useEffect(() => {
    if (!enabled || !query) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      classifyPurchase(query, endpoint, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setAnswer({ query, ranked: result.ranked });
        })
        .catch(() => {
          if (!controller.signal.aborted) setAnswer({ query, ranked: null });
        });
    }, CLASSIFIER_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, endpoint, query]);

  // Only an answer for the text currently on screen counts.
  const current = answer?.query === query ? answer : null;
  return {
    loading: enabled && !!query && !current,
    failed: !!current && current.ranked === null,
    ranked: current?.ranked ?? null,
  };
}

function Field({
  label,
  trailing,
  children,
}: {
  label: string;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: Spacing.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={styles.label}>{label}</Text>
        {trailing}
      </Row>
      {children}
    </View>
  );
}

/** Accepts "12", "12.5", "$12.50", "12,50". */
function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[$\s]/g, '').replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

const styles = StyleSheet.create({
  label: { ...font('600'), fontSize: FontSize.sm, color: Colors.text, letterSpacing: Tracking.ui },
  input: {
    height: ControlHeight + 8,
    paddingHorizontal: Spacing.lg + 4,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surface,
  },
  textInput: { ...font('500'), fontSize: FontSize.md, color: Colors.text, letterSpacing: Tracking.ui },
  inlineInput: { ...font('500'), flex: 1, fontSize: FontSize.md, color: Colors.text, height: '100%' },
  amountText: { ...font('600'), fontSize: FontSize.lg },
  currency: { ...font('600'), fontSize: FontSize.lg, color: Colors.textMuted },
  placeholder: {
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.lg + 4,
    borderRadius: Radius.md + 4,
    backgroundColor: Colors.surface,
  },
  error: { ...font('500'), fontSize: FontSize.sm, color: Colors.approaching, letterSpacing: Tracking.ui },
});
