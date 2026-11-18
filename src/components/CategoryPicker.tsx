import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, ControlHeight, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';
import { newId, useBudget } from '@/lib/store';
import type { Category } from '@/lib/types';

import { Button, Muted, Pill, Row, Subtitle } from './ui';

/**
 * Dropdown-style category field. Tapping opens a bottom sheet listing the
 * budget's categories plus a "New category" option that creates one on the
 * spot (name, emoji, optional monthly plan) and selects it.
 */
export function CategoryPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (categoryId: string) => void;
}) {
  const { state, saveCategoryList, categoriesSaving, categoryById } = useBudget();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('');
  const [budget, setBudget] = useState('');
  const [error, setError] = useState('');

  const selected = value ? categoryById(value) : undefined;

  const close = () => {
    setOpen(false);
    setCreating(false);
  };

  const pick = (id: string) => {
    onChange(id);
    close();
  };

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed || categoriesSaving) return;
    setError('');
    const category: Category = {
      id: newId('cat'),
      name: trimmed,
      emoji: emoji.trim() || '🏷️',
      budget: Math.max(0, Number(budget) || 0),
      elasticity: 'elastic',
      recurring: false,
    };
    try {
      await saveCategoryList([...state.categories, category]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save category.');
      return;
    }
    setName('');
    setEmoji('');
    setBudget('');
    pick(category.id);
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={selected ? `Category: ${selected.name}` : 'Choose a category'}
        style={({ pressed }) => [styles.field, pressed && { opacity: 0.7 }]}>
        {selected ? (
          <Row style={{ flex: 1 }}>
            <Text style={styles.emoji}>{selected.emoji}</Text>
            <Text style={styles.fieldText}>{selected.name}</Text>
          </Row>
        ) : (
          <Text style={[styles.fieldText, { color: Colors.textMuted, flex: 1 }]}>Choose a category</Text>
        )}
        <Ionicons name="chevron-down" size={18} color={Colors.textMuted} />
      </Pressable>

      <Modal transparent visible={open} animationType="slide" onRequestClose={close}>
        <View style={styles.backdropWrap}>
          <Pressable accessibilityLabel="Close" onPress={close} style={styles.backdrop} />
          <View style={[styles.sheet, { paddingBottom: Math.max(Spacing.lg, insets.bottom) }]}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Subtitle>{creating ? 'New category' : 'Category'}</Subtitle>
              <Pressable onPress={close} hitSlop={8} accessibilityLabel="Close">
                <Ionicons name="close" size={22} color={Colors.textMuted} />
              </Pressable>
            </Row>

            {creating ? (
              <View style={{ gap: Spacing.md }}>
                <View style={{ gap: Spacing.xs }}>
                  <Muted>Name</Muted>
                  <TextInput
                    autoFocus
                    value={name}
                    onChangeText={setName}
                    placeholder="e.g. Coffee"
                    placeholderTextColor={Colors.textTertiary}
                    style={styles.input}
                    returnKeyType="done"
                    onSubmitEditing={create}
                  />
                </View>
                <Row style={{ gap: Spacing.md, alignItems: 'flex-end' }}>
                  <View style={{ gap: Spacing.xs, width: 84 }}>
                    <Muted>Emoji</Muted>
                    <TextInput
                      value={emoji}
                      onChangeText={(v) => setEmoji([...v].slice(-2).join(''))}
                      placeholder="🏷️"
                      placeholderTextColor={Colors.textTertiary}
                      style={[styles.input, { textAlign: 'center' }]}
                    />
                  </View>
                  <View style={{ gap: Spacing.xs, flex: 1 }}>
                    <Muted>Monthly plan (optional)</Muted>
                    <Row style={styles.input}>
                      <Text style={styles.currency}>$</Text>
                      <TextInput
                        value={budget}
                        onChangeText={setBudget}
                        placeholder="0"
                        placeholderTextColor={Colors.textTertiary}
                        keyboardType="decimal-pad"
                        style={styles.inlineInput}
                      />
                    </Row>
                  </View>
                </Row>
                {error ? <Text accessibilityRole="alert">{error}</Text> : null}
                <Muted>New categories start as flexible. You can adjust the plan later in What-if.</Muted>
                <Row>
                  <Button label="Back" variant="secondary" onPress={() => setCreating(false)} style={{ flex: 1 }} />
                  <Button label={categoriesSaving ? "Saving…" : "Create & select"} onPress={create} disabled={!name.trim() || categoriesSaving} style={{ flex: 2 }} />
                </Row>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
                {state.categories.map((c) => {
                  const active = c.id === value;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => pick(c.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && { opacity: 0.7 }]}>
                      <Text style={styles.emoji}>{c.emoji}</Text>
                      <Text style={[styles.optionText, active && font('600')]}>{c.name}</Text>
                      {c.elasticity === 'fixed' ? (
                        <Pill label="Fixed" color={Colors.fixed} background={Colors.background} />
                      ) : null}
                      {active ? <Ionicons name="checkmark" size={18} color={Colors.text} /> : null}
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => setCreating(true)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.option, styles.newOption, pressed && { opacity: 0.7 }]}>
                  <View style={styles.plus}>
                    <Ionicons name="add" size={16} color={Colors.onPrimary} />
                  </View>
                  <Text style={[styles.optionText, font('600')]}>New category</Text>
                </Pressable>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    height: ControlHeight + 8,
    paddingHorizontal: Spacing.lg + 4,
    borderRadius: Radius.pill,
    backgroundColor: Colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  fieldText: { ...font('500'), fontSize: FontSize.md, color: Colors.text, letterSpacing: Tracking.ui },
  emoji: { fontSize: 18, width: 26, textAlign: 'center' },
  backdropWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(20,20,20,0.35)' },
  sheet: {
    backgroundColor: Colors.background,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl - 4,
    gap: Spacing.lg,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 12,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
  },
  optionActive: { backgroundColor: Colors.surface },
  optionText: { ...font('500'), fontSize: FontSize.md, color: Colors.text, flex: 1, letterSpacing: Tracking.ui },
  newOption: { marginTop: Spacing.xs },
  plus: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    ...font('500'),
    height: ControlHeight + 4,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    fontSize: FontSize.md,
    color: Colors.text,
    flexDirection: 'row',
    alignItems: 'center',
  },
  inlineInput: { ...font('500'), flex: 1, fontSize: FontSize.md, color: Colors.text, height: '100%' },
  currency: { ...font('500'), fontSize: FontSize.md, color: Colors.textMuted, marginRight: 4 },
});
