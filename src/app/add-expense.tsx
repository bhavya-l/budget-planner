import { useRouter } from 'expo-router';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CategoryPicker } from '@/components/CategoryPicker';
import { CategoryIcon } from '@/components/CategoryIcon';
import { Button, Muted, Row, Screen } from '@/components/ui';
import { Colors, ControlHeight, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { classifyPurchase } from '@/lib/purchaseClassification';
import { newId, useBudget } from '@/lib/store';

/**
 * Add an entry: amount, name, category. Saves straight into the store.
 *
 * The category field is a picker over the budget's existing categories with
 * a "New category" option. When a classification backend is configured
 * (EXPO_PUBLIC_CLASSIFICATION_URL), a "Suggest" link appears next to the
 * category field that asks the service for a guess based on the name.
 */
export default function AddExpenseScreen() {
  const router = useRouter();
  const { state, dispatch, categoryById, refreshCategories } = useBudget();

  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Optional backend suggestion.
  const endpoint = process.env.EXPO_PUBLIC_CLASSIFICATION_URL;
  const canSuggest = !!endpoint?.trim();
  const [suggesting, setSuggesting] = useState(false);
  const [suggestNote, setSuggestNote] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const parsedAmount = parseAmount(amount);
  const canSave = parsedAmount !== null && parsedAmount > 0 && name.trim().length > 0 && state.categories.some(c => c.id === categoryId);

  const suggest = async () => {
    if (!canSuggest || !name.trim() || suggesting) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSuggesting(true);
    setSuggestNote(null);
    try {
      const result = await classifyPurchase(name, endpoint, controller.signal);
      if (controller.signal.aborted) return;
      const snapshot = await refreshCategories();
      if (controller.signal.aborted) return;
      const suggested = snapshot.categories.find(c => c.id === result.categoryId);
      if (result.categoryId && suggested) {
        setCategoryId(result.categoryId);
        setSuggestNote(`Suggested ${suggested.name} (${Math.round(result.confidence * 100)}% sure). Change it if that's wrong.`);
      } else {
        setSuggestNote('Not sure about this one — pick a category below.');
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setSuggestNote(cause instanceof Error ? cause.message : 'Could not get a suggestion.');
      }
    } finally {
      if (!controller.signal.aborted) setSuggesting(false);
      if (request.current === controller) request.current = null;
    }
  };

  const save = () => {
    if (parsedAmount === null || parsedAmount <= 0) {
      setError('Enter an amount greater than $0.');
      return;
    }
    if (!name.trim()) {
      setError('Give the entry a name.');
      return;
    }
    if (!categoryId || !state.categories.some(c => c.id === categoryId)) {
      setError('Pick an active category.');
      return;
    }
    dispatch({
      type: 'UPSERT_TRANSACTION',
      transaction: {
        id: newId('t'),
        description: name.trim(),
        amount: parsedAmount,
        categoryId,
        date: new Date().toISOString(),
        confidence: 1,
        confirmed: true,
      },
    });
    router.back();
  };

  const selected = categoryId ? categoryById(categoryId) : undefined;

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
            setSuggestNote(null);
          }}
          placeholder="e.g. Coffee with Sam"
          placeholderTextColor={Colors.textTertiary}
          style={[styles.input, styles.textInput]}
          returnKeyType="done"
        />
      </Field>

      <Field
        label="Category"
        trailing={
          canSuggest ? (
            <Pressable onPress={suggest} disabled={!name.trim() || suggesting} hitSlop={6}>
              <Text style={[styles.suggest, (!name.trim() || suggesting) && { opacity: 0.4 }]}>
                {suggesting ? 'Suggesting…' : 'Suggest from name'}
              </Text>
            </Pressable>
          ) : undefined
        }>
        <CategoryPicker
          value={categoryId}
          onChange={(id) => {
            setCategoryId(id);
            setError(null);
          }}
        />
        {suggestNote ? <Muted>{suggestNote}</Muted> : null}
      </Field>

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <View style={{ flex: 1 }} />

      {canSave && selected ? (
        <Row style={{ justifyContent: 'center' }}>
          <CategoryIcon category={selected} size={24} />
          <Muted style={{ textAlign: 'center', flexShrink: 1 }}>
            {formatMoney(parsedAmount)} · {name.trim()} · {selected.name}
          </Muted>
        </Row>
      ) : null}
      <Button label="Save entry" onPress={save} disabled={!canSave} />
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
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
  suggest: { ...font('600'), fontSize: FontSize.sm, color: Colors.text, letterSpacing: Tracking.ui, textDecorationLine: 'underline' },
  error: { ...font('500'), fontSize: FontSize.sm, color: Colors.approaching, letterSpacing: Tracking.ui },
});
