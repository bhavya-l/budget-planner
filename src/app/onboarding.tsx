import { GoalSetup } from '@/components/GoalSetup';
import { emptyGoalSetup, goalSetupProblem, savingsPlan } from '@/lib/goalSetup';
import { CategoryIcon } from '@/components/CategoryIcon';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AllocationSummary, CategorySetup } from '@/components/CategorySetup';
import { Body, Button, Card, Muted, Row, SectionHeader, Title } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, font } from '@/constants/theme';
import { categoryDraft, draftProblem, finishCategories, moneyCents } from '@/lib/categorySetup';
import { formatMoney } from '@/lib/format';
import { newId, useBudget } from '@/lib/store';

/** All setup edits remain drafts until the final confirmation saves the shared list. */
export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { state, dispatch, saveCategoryList, refreshCategories, resetApp } = useBudget();
  const [step, setStep] = useState(0);
  const [income, setIncome] = useState(state.settings.monthlyIncome ? String(state.settings.monthlyIncome) : '');
  const [draft, setDraft] = useState(() => categoryDraft(state.categories));
  const [revision, setRevision] = useState(state.categoryRevision);
  const [existingIds, setExistingIds] = useState(() => new Set(state.categories.map(c => c.id)));
  const [goals, setGoals] = useState(emptyGoalSetup);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const incomeCents = moneyCents(income);
  const categoryError = draftProblem(draft);
  const goalError = goalSetupProblem(goals, draft, incomeCents ?? 0);
  const plan = savingsPlan(draft, incomeCents ?? 0, goals);
  const validGoal = !goalError;
  const stale = revision !== state.categoryRevision;
  const canContinue = step === 0 ? incomeCents !== null : step === 1 ? !categoryError : step === 2 ? validGoal : true;

  const finish = async () => {
    if (busy || incomeCents === null || categoryError || !validGoal || stale) return;
    setBusy(true); setError('');
    try {
      const savedCategories = await saveCategoryList(finishCategories(plan.categories), revision);
      for (const g of goals.custom) {
        if (!state.goals.some(existing => existing.id === g.id)) dispatch({ type: 'ADD_GOAL', goal: {
          id: g.id, name: g.name.trim(), target: moneyCents(g.amount)! / 100, saved: 0, monthlyContribution: 0,
        } });
      }
      const now = new Date();
      dispatch({ type: 'CONFIRM_SETUP', snapshot: savedCategories, capturedAt: now.toISOString(), settings: {
        ...state.settings,
        monthlyIncome: incomeCents / 100, onboarded: true,
        monthlySavingsPlan: {
          month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
          incomeCents,
          target: plan.target / 100, mode: goals.mode, value: Number(goals.value),
          allocationMethod: 'income-share',
          overrides: Object.fromEntries(draft.filter(c => c.elasticity === 'elastic' && goals.overrides[c.id] !== undefined)
            .map(c => [c.id, (plan.contributions[c.id] ?? 0) / 100])),
        },
      } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save setup. Your draft has been kept.');
    } finally { setBusy(false); }
  };

  const loadSaved = async () => {
    setBusy(true); setError('');
    try {
      const snapshot = await refreshCategories();
      setDraft(categoryDraft(snapshot.categories));
      setExistingIds(new Set(snapshot.categories.map(c => c.id)));
      setRevision(snapshot.revision);
      setStep(1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load categories.'); }
    finally { setBusy(false); }
  };

  const status = <>
    {stale ? <Text accessibilityRole="alert" style={styles.error}>The saved categories changed. Load the saved list before confirming.</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {stale || error ? <>
      <Muted>Loading replaces your category draft; income and goal entries are kept.</Muted>
      <Button label="Load saved categories" variant="secondary" disabled={busy} onPress={() => void loadSaved()} />
    </> : null}
  </>;

  return <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={[styles.shell, { paddingTop: insets.top + 12 }]}>
      <View style={styles.progress}>
        <View style={styles.progressTrack}>{['Income', 'Categories', 'Goals', 'Confirm'].map((label, i) =>
          <View key={label} style={{ flex: 1, gap: 6 }}>
            <View style={[styles.progressLine, i <= step && { backgroundColor: Colors.text }]} />
            <Text style={[styles.progressLabel, i === step && { color: Colors.text }]}>{label}</Text>
          </View>)}</View>
      </View>
      {step === 1 ? <>
        {stale || error ? <View style={styles.status}>{status}</View> : null}
        <CategorySetup draft={draft} onChange={setDraft} existingIds={existingIds} incomeCents={incomeCents ?? 0}
          onBack={() => setStep(0)} onContinue={() => setStep(2)} />
      </> : step === 2 ? <GoalSetup draft={goals} onChange={setGoals} categories={draft} income={incomeCents ?? 0}
        onBack={() => setStep(1)} onContinue={() => setStep(3)} /> : <>
      <ScrollView key={step} style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    {step === 0 ? <>
      <Title>Start with your monthly income</Title>
      <Body>Use your take-home income after tax. If it varies, use a monthly estimate you are comfortable planning around.</Body>
      <Card>
        <Muted>Monthly income ($)</Muted>
        <TextInput accessibilityLabel="Monthly take-home income in dollars" value={income} onChangeText={setIncome}
          keyboardType="decimal-pad" placeholder="Enter amount" style={styles.input} />
        <Muted>Enter 0 if you currently have no income. You can change this later.</Muted>
      </Card>
      {income.trim() && incomeCents === null ? <Text style={styles.error}>Enter a nonnegative amount with up to two decimal places.</Text> : null}
    </> : null}

    {step === 3 ? <>
      <Title>Your starting plan</Title>
      <Body>Review your categories and monthly amounts. Saving makes this the list used throughout the app.</Body>
      <AllocationSummary draft={plan.categories} incomeCents={incomeCents ?? 0} />
      <Button label="Edit income" variant="ghost" disabled={busy} onPress={() => setStep(0)} />
      <SectionHeader title="Monthly category budgets" />
      <Muted>For flexible categories, Current is what you entered and Goal includes your savings plan. Confirming saves the goal amounts; fixed budgets stay unchanged.</Muted>
      <Card>{plan.categories.map(c => <Row key={c.id} style={styles.spread}>
        <Row style={{ flex: 1 }}><CategoryIcon category={c} size={28} /><Body style={{ flexShrink: 1 }}>{c.name}</Body></Row>
        {c.elasticity === 'elastic' ? <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Muted>Current · {formatMoney((moneyCents(draft.find(original => original.id === c.id)?.amount ?? '') ?? 0) / 100)}</Muted>
          <Body style={{ color: Colors.onPace, ...font('600') }}>Goal · {formatMoney((moneyCents(c.amount) ?? 0) / 100)}</Body>
        </View> : <Body>{formatMoney((moneyCents(c.amount) ?? 0) / 100)}</Body>}
      </Row>)}</Card>
      <Button label="Edit categories" variant="ghost" disabled={busy} onPress={() => setStep(1)} />
      <Card>
        <Body>Monthly savings target: {formatMoney(plan.target / 100)}</Body>
        {plan.shortfall > 0 ? <Text style={styles.error}>Target shortfall: {formatMoney(plan.shortfall / 100)}. You can still confirm this plan.</Text> : null}
        {goals.custom.map(g => <Body key={g.id}>{g.name.trim()} · {formatMoney(moneyCents(g.amount)! / 100)} target</Body>)}
      </Card>
      <Button label="Edit goals" variant="ghost" disabled={busy} onPress={() => setStep(2)} />
      <Muted>Budgets above your income are allowed. Unallocated money stays available as a buffer. You can edit amounts later in What-if.</Muted>
    </> : null}

    {status}
    {existingIds.size > 0 ? <Button label="Reset app for a new category list" variant="ghost" disabled={busy} onPress={() => void resetApp()} /> : null}
    </ScrollView>
    <View style={[styles.footer, { paddingBottom: Math.max(12, insets.bottom) }]}>
    <Row>
      {step > 0 ? <Button label="Back" variant="secondary" style={{ flex: 1 }} disabled={busy} onPress={() => setStep(step - 1)} /> : null}
      <Button label={busy ? 'Saving…' : step === 3 ? 'Confirm and start' : 'Continue'} style={{ flex: 2 }}
        disabled={busy || !canContinue || (step === 3 && (stale || !!categoryError || incomeCents === null || !validGoal))}
        onPress={() => step === 3 ? void finish() : setStep(step + 1)} />
    </Row>
    </View>
    </>}
    </View>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  shell: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', minHeight: 0 },
  progress: { paddingHorizontal: 20, paddingBottom: 8 },
  progressTrack: { flexDirection: 'row', gap: 8 },
  progressLine: { height: 3, borderRadius: 3, backgroundColor: Colors.surfaceStrong },
  progressLabel: { ...font('500'), fontSize: 10, color: Colors.textTertiary },
  content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 20, gap: 16 },
  status: { paddingHorizontal: 20, gap: 8 },
  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  input: { minHeight: 48, padding: Spacing.md, fontSize: FontSize.md, color: Colors.text,
    backgroundColor: Colors.background, borderRadius: Radius.sm },
  spread: { justifyContent: 'space-between', flexWrap: 'wrap' },
  error: { color: Colors.overBudget, fontSize: FontSize.sm },
});
