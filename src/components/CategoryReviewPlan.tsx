import { useMemo, useState, type ReactNode } from 'react';
import { CategoryIcon } from './CategoryIcon';
import { Text, TextInput, View, StyleSheet } from 'react-native';
import { Body, Button, Card, Muted, Pill, Row, SectionHeader, Subtitle } from './ui';
import { Colors, FontSize, Radius, Spacing, font } from '@/constants/theme';
import { proposedPlan } from '@/lib/categoryPlan';
import { applyCategoryReview } from '@/lib/categories';
import { formatMoney } from '@/lib/format';
import { useBudget, newId } from '@/lib/store';
import type { MonthlyReport, ReportProposal } from '@/lib/monthlyReport';

export function CategoryReviewPlan({ report, renderProposal }: { report: MonthlyReport; renderProposal: (p: ReportProposal, i: number) => ReactNode }) {
  const { state, dispatch, refreshCategories } = useBudget();
  const [baseline] = useState(() => state.categories.map(c => ({ ...c })));
  const [prefix] = useState(() => newId('review'));
  const [choices, setChoices] = useState<(boolean | null)[]>(() => report.proposals.map(() => null));
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [year, month] = report.month.split('-').map(Number);
  const effectiveMonth = `${year + (month === 12 ? 1 : 0)}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}`;
  const applied = state.categoryAppliedMonth === effectiveMonth;
  const plan = useMemo(() => proposedPlan(baseline, report.proposals, choices.map(Boolean), prefix), [baseline, report, choices, prefix]);
  const edited = plan.categories.map(c => ({ ...c, budget: edits[c.id] === undefined ? c.budget : Number(edits[c.id]) }));
  const valid = Object.values(edits).every(v => /^\d+(\.\d{1,2})?$/.test(v) && Number.isFinite(Number(v)) && Number(v) <= Number.MAX_SAFE_INTEGER / 100);
  const total = edited.reduce((sum, c) => sum + Math.round(c.budget * 100), 0);
  const before = baseline.reduce((sum, c) => sum + Math.round(c.budget * 100), 0);
  const stale = state.categoryRevision !== report.categoryRevision;
  if (applied) return <Card><Subtitle>Review applied for {effectiveMonth}</Subtitle><Body>Your active categories have been updated. Existing purchases keep their original categories.</Body></Card>;
  if (!report.proposals.length) return <Card><Subtitle>No category changes suggested</Subtitle><Muted>Your categories stay as they are.</Muted></Card>;
  return <>
    <Muted>Choose which suggestions to accept for {effectiveMonth}. Nothing changes until you apply this review.</Muted>
    {report.proposals.map((p, i) => <View key={i} style={{ gap: Spacing.sm }}>
      {renderProposal(p, i)}
      <Row>
        <Button label={choices[i] === true ? 'Accepted ✓' : 'Accept'} variant={choices[i] === true ? 'primary' : 'secondary'} disabled={busy} style={{ flex: 1 }} onPress={() => { setChoices(v => v.map((c, j) => j === i ? true : c)); setEdits({}); }} />
        <Button label={choices[i] === false ? 'Rejected ✓' : 'Reject'} variant={choices[i] === false ? 'primary' : 'secondary'} disabled={busy} style={{ flex: 1 }} onPress={() => { setChoices(v => v.map((c, j) => j === i ? false : c)); setEdits({}); }} />
      </Row>
    </View>)}
    <SectionHeader title="Before and after" />
    <Card><Subtitle>Current categories</Subtitle>
      {baseline.map(c => <Row key={c.id} style={styles.row}><Row><CategoryIcon category={c} size={28} /><Body>{c.name}</Body></Row><Muted>{formatMoney(c.budget)}{plan.removed.has(c.id) ? ' · Replaced' : ''}</Muted></Row>)}
      <Body>Total monthly budget: {formatMoney(before / 100)}</Body>
    </Card>
    <Card><Subtitle>Proposed for {effectiveMonth}</Subtitle>
      <Muted>Budgets are combined for merges and divided evenly for splits. Additions share Other’s budget. Adjust the amounts below. Changing a decision resets these edits.</Muted>
      {edited.map(c => <View key={c.id} style={{ gap: Spacing.xs }}>
        <Row style={styles.row}><Row><CategoryIcon category={c} size={28} /><Body>{c.name}</Body></Row>{plan.added.has(c.id) ? <Pill label="New" color={Colors.approaching} background={Colors.approachingSoft} /> : null}</Row>
        <Row><Muted>Monthly budget ($)</Muted><TextInput accessibilityLabel={`${c.name} monthly budget in dollars`} editable={!busy} keyboardType="decimal-pad" style={styles.input}
          value={edits[c.id] ?? c.budget.toFixed(2)} onChangeText={value => setEdits(v => ({ ...v, [c.id]: value }))} /></Row>
      </View>)}
      <Body>Total monthly budget: {valid ? formatMoney(total / 100) : 'Check amounts'}</Body>
      {valid ? <Muted>{total === before ? 'Overall budget unchanged' : `Overall budget change: ${formatMoney((total - before) / 100, { sign: true })}`}</Muted> : <Muted>Enter nonnegative amounts with up to two decimal places.</Muted>}
    </Card>
    {stale ? <Muted>Categories changed since this report. Reopen the report to review the latest plan before applying.</Muted> : null}
    {error ? <Text accessibilityRole="alert">{error}</Text> : null}
    <Button label={busy ? 'Applying…' : 'Apply changes'} disabled={busy || stale || !valid || choices.some(c => c === null)} onPress={async () => {
      setBusy(true); setError('');
      try {
        const result = await applyCategoryReview({ revision: report.categoryRevision, categories: edited }, effectiveMonth);
        dispatch({ type: 'SYNC_CATEGORIES', snapshot: result });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not apply changes.');
        // Recover a successful server commit if its response was lost.
        await refreshCategories().catch(() => {});
      } finally { setBusy(false); }
    }} />
    <Muted>Applying saves your decisions for this month. Earlier purchases and reports are preserved.</Muted>
  </>;
}
const styles = StyleSheet.create({
  row: { justifyContent: 'space-between', flexWrap: 'wrap' },
  input: { flex: 1, minHeight: 44, padding: Spacing.sm, borderRadius: Radius.sm, backgroundColor: Colors.background, color: Colors.text, ...font('500'), fontSize: FontSize.md },
});
