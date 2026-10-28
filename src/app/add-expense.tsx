import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, Muted, Screen } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing } from '@/constants/theme';
import { classifyPurchase, type ClassificationResult } from '@/lib/purchaseClassification';
import { getCategories } from '@/lib/categories';
import type { Category } from '@/lib/types';

/** Classify a draft; amount extraction and transaction saving are separate steps. */
export default function AddExpenseScreen() {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryRefresh, setCategoryRefresh] = useState(0);
  const [text, setText] = useState('');
  const [result, setResult] = useState<ClassificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  const endpoint = process.env.EXPO_PUBLIC_CLASSIFICATION_URL;

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    setCategoryError(null);
    getCategories(process.env.EXPO_PUBLIC_CATEGORIES_URL, controller.signal)
      .then((items) => { if (!controller.signal.aborted) setCategories(items); })
      .catch(() => {
        if (!controller.signal.aborted) setCategoryError('Category details are unavailable.');
      });
    return () => controller.abort();
  }, [categoryRefresh]);

  const classify = async () => {
    if (activeRequest.current || !text.trim()) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setResult(null);
    setError(null);
    try {
      const suggestion = await classifyPurchase(text, endpoint, controller.signal);
      if (!controller.signal.aborted) setResult(suggestion);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Couldn’t classify this purchase. Please try again.');
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
      if (activeRequest.current === controller) activeRequest.current = null;
    }
  };

  const changeText = (value: string) => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setLoading(false);
    setText(value);
    setResult(null);
    setError(null);
  };
  const suggestedCategory = categories.find((category) => category.id === result?.categoryId);

  return (
    <Screen>
      <Muted>Describe it in one line. Include the amount.</Muted>
      <TextInput
        autoFocus
        accessibilityLabel="Purchase description"
        value={text}
        onChangeText={changeText}
        placeholder='e.g. "coffee at starbucks 5.40"'
        placeholderTextColor={Colors.textMuted}
        style={styles.input}
        returnKeyType="done"
      />
      <Muted>
        {endpoint?.trim()
          ? 'Classify sends this description to our service and TypeSafe AI to suggest a category using your current categories. Nothing is saved.'
          : 'Purchase classification isn’t available yet. Text entered here won’t be saved.'}
      </Muted>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {categoryError || (result?.categoryId && !suggestedCategory) ? (
        <>
          {categoryError ? <Muted>{categoryError}</Muted> : null}
          <Button label="Reload categories" variant="ghost" onPress={() => setCategoryRefresh((value) => value + 1)} />
        </>
      ) : null}
      {result ? (
        <Card>
          <Muted>{result.categoryId !== null ? 'Suggested category' : 'More detail needed'}</Muted>
          <Text style={styles.result}>
            {suggestedCategory
              ? `${suggestedCategory.emoji} ${suggestedCategory.name}`
              : result.categoryId !== null
                ? 'Category details are unavailable. Reload categories to see the suggestion.'
                : 'Describe one purchase and what it was for, then try again.'}
          </Text>
          <Muted>
            {result.categoryId !== null ? `Category confidence: ${Math.round(result.confidence * 100)}%. ` : ''}
            This purchase has not been saved.
          </Muted>
        </Card>
      ) : null}

      <View style={{ flex: 1 }} />
      <Button
        label={loading ? 'Classifying…' : 'Classify purchase'}
        onPress={classify}
        disabled={loading || !text.trim() || !endpoint?.trim()}
      />
      <Button label="Cancel" variant="ghost" onPress={() => {
        activeRequest.current?.abort();
        router.back();
      }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { color: Colors.text, fontSize: FontSize.sm },
  result: { color: Colors.text, fontSize: FontSize.md, fontWeight: '600' },
  input: {
    fontSize: FontSize.lg,
    color: Colors.text,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.lg,
  },
});
