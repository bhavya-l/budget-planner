import Slider from '@react-native-community/slider';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CategoryIcon } from './CategoryIcon';
import { Body, Button, Muted, Row, Title } from './ui';
import { Colors, font } from '@/constants/theme';
import { type CategoryDraft, moneyCents } from '@/lib/categorySetup';
import { goalSetupProblem, savingsPlan, savingsTarget, type GoalSetupDraft } from '@/lib/goalSetup';
import { formatMoney } from '@/lib/format';
import { newId } from '@/lib/store';

export function GoalSetup({ draft, onChange, categories, income, onBack, onContinue }: {
  draft: GoalSetupDraft; onChange: (value: GoalSetupDraft) => void; categories: CategoryDraft[];
  income: number; onBack: () => void; onContinue: () => void;
}) {
  const [page, setPage] = useState(0);
  const [categoryPage, setCategoryPage] = useState(0);
  const [customPage, setCustomPage] = useState(0);
  const visibleCustomPage = Math.min(customPage, Math.max(0, draft.custom.length - 1));
  const insets = useSafeAreaInsets();
  const flexible = categories.filter(c => c.elasticity === 'elastic');
  const plan = savingsPlan(categories, income, draft);
  const problem = goalSetupProblem({ ...draft, custom: page < 2 ? [] : draft.custom, overrides: page === 0 ? {} : draft.overrides }, categories, income);
  const update = (patch: Partial<GoalSetupDraft>) => onChange({ ...draft, ...patch,
    ...(patch.value !== undefined || patch.mode !== undefined ? { overrides: {} } : {}) });
  const contributionLabel = (cents: number) => `${formatMoney(cents / 100)}${income > 0 ? ` · ${(cents / income * 100).toFixed(3).replace(/\.?0+$/, '')}% of income` : ''}`;
  const setOverride = (id: string, value?: string) => {
    const overrides = Object.fromEntries(flexible.filter(c => draft.overrides[c.id] !== undefined)
      .map(c => [c.id, ((plan.contributions[c.id] ?? 0) / 100).toFixed(2)]));
    if (value === undefined) delete overrides[id]; else overrides[id] = value;
    update({ overrides });
  };
  const mode = (next: GoalSetupDraft['mode']) => {
    if (next === draft.mode) return;
    const target = savingsTarget(draft, income) ?? 0;
    update({ mode: next, value: next === 'amount' ? (target / 100).toFixed(2) : income ? String(Math.round(target / income * 10000) / 100) : '0' });
  };
  return <View style={{ flex: 1, minHeight: 0 }}>
    <ScrollView key={page} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Muted>{page + 1} / 3 · {['Monthly savings', 'Category preferences', 'Personal goals'][page]}</Muted>
      <Title>{['How much this month?', 'Where would you cut back?', 'Anything else in mind?'][page]}</Title>
      {page === 0 ? <>
        <Muted>Choose a savings target. Money already left over counts toward it.</Muted>
        <Row>{(['percent', 'amount'] as const).map(m => <Button key={m} label={m === 'percent' ? '% of income' : 'Dollar amount'} variant={draft.mode === m ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => mode(m)} />)}</Row>
        {draft.mode === 'percent' ? <Row>{[5, 10, 15].map(n => <Button key={n} label={`${n}%`} variant={draft.value === String(n) ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => update({ value: String(n) })} />)}</Row> : null}
        <Row><TextInput accessibilityLabel={draft.mode === 'percent' ? 'Savings percentage' : 'Monthly savings in dollars'} style={[styles.input, { flex: 1 }]} keyboardType="decimal-pad" value={draft.value} onChangeText={value => update({ value })} /><Body>{draft.mode === 'percent' ? '%' : '$ / month'}</Body></Row>
        <Body>{formatMoney(plan.target / 100)} monthly target</Body>
        <Muted>Savings are split equally across flexible categories unless you choose preferences. Fixed budgets stay unchanged.</Muted>
        <Button label="No monthly target" variant="ghost" onPress={() => update({ value: '0', overrides: {} })} />
      </> : null}
      {page === 1 ? <>
        <Muted>Choose where your savings come from. Preferences take a share of your target; other flexible categories split the rest equally.</Muted>
        <View style={{ gap: 4 }}>
          <Body>Monthly target: {contributionLabel(plan.target)}</Body>
          <Muted>Already available: {contributionLabel(Math.min(plan.target, plan.existingSurplus))}</Muted>
          <Muted>To find in categories: {contributionLabel(plan.needed)}</Muted>
        </View>
        {flexible.length === 0 ? <Body>No flexible categories. Go back to Categories to change a category’s type.</Body> : null}
        {flexible.slice(categoryPage * 4, categoryPage * 4 + 4).map(c => {
          const selected = draft.overrides[c.id] !== undefined;
          const contribution = plan.contributions[c.id] ?? 0;
          const otherPreferred = plan.preferred - (selected ? contribution : 0);
          const maximum = Math.max(0, Math.min(moneyCents(c.amount) ?? 0, plan.needed - otherPreferred));
          return <View key={c.id} style={styles.category}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setOverride(c.id, selected ? undefined : (contribution / 100).toFixed(2))} style={styles.categoryName}>
              <CategoryIcon category={c} size={28} /><Body style={{ flex: 1 }}>{c.name}</Body><Text style={{ color: Colors.text }}>{selected ? '✓' : '+'}</Text>
            </Pressable>
            <Muted>{selected ? 'Your preference' : 'Automatic'}: {contributionLabel(contribution)}</Muted>
            {selected ? <>
              <Slider accessibilityLabel={`${c.name} contribution to monthly savings`} minimumValue={0} maximumValue={maximum || 1}
                disabled={maximum === 0} step={1} value={contribution} minimumTrackTintColor={Colors.primary}
                maximumTrackTintColor={Colors.surfaceStrong} thumbTintColor={Colors.primary}
                onValueChange={value => setOverride(c.id, (Math.round(value) / 100).toFixed(2))} />
              <Row style={{ justifyContent: 'space-between' }}><Muted>0</Muted><Muted>Max {contributionLabel(maximum)}</Muted></Row>
            </> : null}
          </View>;
        })}
        {flexible.length > 4 ? <Row style={{ justifyContent: 'space-between' }}><Button label="Previous" variant="ghost" disabled={categoryPage === 0} onPress={() => setCategoryPage(categoryPage - 1)} /><Muted>{categoryPage + 1} / {Math.ceil(flexible.length / 4)}</Muted><Button label="Next" variant="ghost" disabled={(categoryPage + 1) * 4 >= flexible.length} onPress={() => setCategoryPage(categoryPage + 1)} /></Row> : null}
        <Muted>Preferences: {contributionLabel(plan.preferred)} · Automatic: {contributionLabel(plan.automaticTotal)}</Muted>
        {plan.unallocated > 0 ? <Text style={styles.warning}>{formatMoney(plan.unallocated / 100)} still unallocated. Increase a preference or leave more categories on automatic.</Text> : null}
        <Muted>Contributions cannot exceed a category’s budget. Changing your monthly target resets preferences.</Muted>
        <Button label="Skip category preferences" variant="ghost" onPress={() => { update({ overrides: {} }); setPage(2); }} />
      </> : null}
      {page === 2 ? <>
        <Muted>Add a trip, emergency fund, or another milestone. These are separate targets and won’t reduce your budgets again.</Muted>
        {draft.custom.slice(visibleCustomPage, visibleCustomPage + 1).map((g) => <View key={g.id} style={styles.category}>
          <TextInput accessibilityLabel={`Goal ${visibleCustomPage + 1} name`} placeholder="e.g. Summer trip" maxLength={100} style={styles.input} value={g.name} onChangeText={name => update({ custom: draft.custom.map(item => item.id === g.id ? { ...item, name } : item) })} />
          <Row><TextInput accessibilityLabel={`Goal ${visibleCustomPage + 1} target in dollars`} placeholder="Target ($)" keyboardType="decimal-pad" style={[styles.input, { flex: 1 }]} value={g.amount} onChangeText={amount => update({ custom: draft.custom.map(item => item.id === g.id ? { ...item, amount } : item) })} /><Button label="Remove" variant="ghost" onPress={() => update({ custom: draft.custom.filter(item => item.id !== g.id) })} /></Row>
        </View>)}
        {draft.custom.length > 1 ? <Row style={{ justifyContent: 'space-between' }}><Button label="Previous" variant="ghost" disabled={visibleCustomPage === 0} onPress={() => setCustomPage(visibleCustomPage - 1)} /><Muted>{visibleCustomPage + 1} / {draft.custom.length}</Muted><Button label="Next" variant="ghost" disabled={visibleCustomPage === draft.custom.length - 1} onPress={() => setCustomPage(visibleCustomPage + 1)} /></Row> : null}
        <Button label="+ Add a personal goal" variant="secondary" onPress={() => { setCustomPage(draft.custom.length); update({ custom: [...draft.custom, { id: newId('g'), name: '', amount: '' }] }); }} />
        {draft.custom.length === 0 ? <Muted>You can also add these later.</Muted> : null}
      </> : null}
      {problem ? <Text accessibilityRole="alert" style={styles.warning}>{problem}</Text> : null}
    </ScrollView>
    <View style={[styles.footer, { paddingBottom: Math.max(12, insets.bottom) }]}>
      {plan.shortfall > 0 ? <Text style={styles.warning}>You’re {formatMoney(plan.shortfall / 100)} short of your target. Adjust your plan, or continue with this shortfall.</Text> : null}
      <Row><Button label="Back" variant="secondary" style={{ flex: 1 }} onPress={() => page > 0 ? setPage(page - 1) : onBack()} /><Button label={page === 2 ? 'Review plan' : 'Continue'} style={{ flex: 2 }} disabled={!!problem} onPress={() => page < 2 ? setPage(page + 1) : onContinue()} /></Row>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingVertical: 16, gap: 12 },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.surface, color: Colors.text, fontSize: 16, ...font('500') },
  category: { paddingVertical: 8, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  categoryName: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  warning: { color: Colors.overBudget, fontSize: 13 },
});
