import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Button, Card, Divider, Muted, Pill, Row, SectionHeader, Subtitle, Title } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { loadMonthlyReport, reportInput, summarizeReportSpending, type MonthlyReport, type ReportProposal } from '@/lib/monthlyReport';
import { useBudget } from '@/lib/store';
import { CategoryReviewPlan } from '@/components/CategoryReviewPlan';
import { CategoryIcon } from '@/components/CategoryIcon';

const reportTabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'spending', label: 'Spending' },
  { id: 'suggestions', label: 'Suggestions' },
] as const;

export default function DemoReportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const [tab, setTab] = useState<(typeof reportTabs)[number]['id']>('overview');
  const { state, dispatch, refreshCategories } = useBudget();
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const input = useMemo(() => reportInput(state.transactions, state.categories, state.categoryRevision),
    [state.transactions, state.categories, state.categoryRevision]);
  const spending = useMemo(() => summarizeReportSpending(input, state.categories), [input, state.categories]);
  const cached = state.latestMonthlyReport;
  const appliedForReview = state.categoryAppliedMonth === `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const report = cached && (cached.key === input.key || (appliedForReview && cached.report.month === input.body.month)) ? cached.report : undefined;
  const snapshot = report?.snapshot ?? spending;
  const savingsGoal = state.settings.monthlySavingsPlan?.month === input.body.month
    ? state.settings.monthlySavingsPlan
    : state.demoMonthlySavingsPlan?.month === input.body.month ? state.demoMonthlySavingsPlan : undefined;
  const isDemoSavingsGoal = !!savingsGoal && savingsGoal === state.demoMonthlySavingsPlan;
  const savedIncomeCents = savingsGoal?.incomeCents;
  const incomeCents = savedIncomeCents ?? Math.round(state.settings.monthlyIncome * 100);
  const savingsCents = incomeCents - snapshot.totalSpentCents;
  const targetCents = savingsGoal ? Math.round(savingsGoal.target * 100) : null;
  const savingsDifference = targetCents === null ? null : savingsCents - targetCents;
  const changed = new Set(report?.proposals.flatMap(p => p.sourceCategoryIds) ?? []);
  const [year, month] = input.body.month.split('-').map(Number);
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  useEffect(() => {
    let active = true;
    setError('');
    if (report || !input.hasData) { setLoading(false); return; }
    setLoading(true);
    loadMonthlyReport(input).then(value => {
      if (active) dispatch({ type: 'SAVE_MONTHLY_REPORT', cached: { key: input.key, report: value } });
    }).catch(cause => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load the review.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [input.key, attempt, report, dispatch]);

  return <ScrollView ref={scrollRef} style={styles.screen} stickyHeaderIndices={input.hasData ? [1] : undefined}
    keyboardShouldPersistTaps="handled">
    <View style={styles.header}>
      <Row><Pill label="DEMO REPORT" /><Muted>{monthLabel}</Muted></Row>
      <Title>Your month in review</Title>
      <Muted>A look at your spending and category suggestions. Your budget stays unchanged.</Muted>
    </View>
    {input.hasData ? <View style={styles.tabHeader}>
      <View accessibilityRole="tablist" style={styles.tabBar}>
        {reportTabs.map(item => <Pressable key={item.id} accessibilityRole="tab"
          accessibilityState={{ selected: tab === item.id }}
          accessibilityLabel={item.id === 'spending' ? 'Category spending' : item.id === 'suggestions' ? 'Category suggestions' : 'Spending and savings overview'}
          onPress={() => { setTab(item.id); scrollRef.current?.scrollTo({ y: 0, animated: false }); }}
          style={({ pressed }) => [styles.tab, tab === item.id && styles.selectedTab, pressed && styles.pressed]}>
          <Text style={[styles.tabLabel, tab === item.id && styles.selectedTabLabel]}>{item.label}</Text>
        </Pressable>)}
      </View>
    </View> : null}
    <View style={[styles.content, { paddingBottom: insets.bottom + Spacing.xxl }]}>
      {!input.hasData ? <Card>
        <Subtitle>No purchases to review</Subtitle>
        <Body>There are no confirmed purchases for {monthLabel}. Use DEMO on Daily Purchases to load a sample month.</Body>
        <Button label="Back to Daily Purchases" variant="secondary" onPress={() => router.back()} />
      </Card> : null}
      {input.hasData && tab === 'overview' ? <Card>
        {savingsGoal && targetCents !== null ? <View style={styles.savingsGoal}>
          <Text style={styles.name}>Monthly savings goal</Text>
          <Text style={styles.total}>{formatMoney(targetCents / 100)}</Text>
          <Body>{savingsGoal.mode === 'percent' ? `${savingsGoal.value}% of monthly income` : 'Monthly savings target'} · {monthLabel}</Body>
        </View> : null}
        <Muted>Total spending</Muted>
        <Text style={styles.total}>{formatMoney(snapshot.totalSpentCents / 100)}</Text>
        <Muted>{snapshot.includedCount} confirmed purchases</Muted>
        <Divider />
        <Muted>Total savings{savedIncomeCents === undefined ? ' (estimated)' : ''}</Muted>
        <Text style={[styles.total, { color: savingsCents < 0 ? Colors.overBudget : Colors.onPace }]}>{formatMoney(savingsCents / 100)}</Text>
        {savedIncomeCents === undefined ? <Muted>Using your current monthly income; income for {monthLabel} was not saved.</Muted> : null}
        {savingsDifference !== null ? <>
          <Row><Pill label={`${savedIncomeCents === undefined ? 'Estimated: ' : ''}${savingsDifference >= 0 ? 'Monthly savings goal met' : 'Monthly savings goal not met'}`}
            color={savingsDifference >= 0 ? Colors.onPace : Colors.overBudget}
            background={savingsDifference >= 0 ? Colors.onPaceSoft : Colors.overBudgetSoft} /></Row>
          <Body>{savingsDifference === 0 ? 'Exactly on target' : `${formatMoney(Math.abs(savingsDifference) / 100)} ${savingsDifference > 0 ? 'above target' : 'short of target'}`}</Body>
        </> : <Muted>No savings goal saved for {monthLabel}.</Muted>}
        {savingsCents < 0 ? <Muted>Negative savings means recorded spending exceeded income.</Muted> : null}
      </Card> : null}
      {input.hasData && tab === 'spending' ? <CategorySpending snapshot={snapshot} changed={changed} /> : null}
      {tab === 'suggestions' && loading ? <Card>
        <Row><ActivityIndicator color={Colors.text} /><Subtitle>Reviewing your month…</Subtitle></Row>
        <Muted>Purchase details are sent to your backend for local model analysis. This may take a few minutes.</Muted>
        {cached && !report ? <Muted>Your data has changed. Updating the saved review.</Muted> : null}
      </Card> : null}
      {tab === 'suggestions' && error ? <Card>
        <Subtitle>Category suggestions unavailable</Subtitle>
        <Text accessibilityRole="alert" style={styles.body}>{error}</Text>
        <Muted>No category changes were made. Any previous successful report is still saved.</Muted>
        <Button label="Retry review" variant="secondary" onPress={() => {
          setLoading(true); setError('');
          refreshCategories().then(() => setAttempt(n => n + 1)).catch(cause => {
            setLoading(false); setError(cause instanceof Error ? cause.message : 'Could not refresh categories.');
          });
        }} />
      </Card> : null}
      {tab === 'suggestions' && report ? <ReportSuggestions report={report} /> : null}
    </View>
  </ScrollView>;
}

function CategorySpending({ snapshot, changed }: { snapshot: MonthlyReport['snapshot']; changed: Set<string> }) {
  const { categoryById } = useBudget();
  const categories = [...snapshot.categories].sort((a, b) => b.spentCents - a.spentCents);
  const max = Math.max(1, ...categories.flatMap(c => [c.spentCents, c.budgetCents]));
  return <>
    <SectionHeader title="Spending by category" />
    <Card>
      {categories.map(c => {
        const hasBudget = c.budgetCents > 0;
        const difference = c.spentCents - c.budgetCents;
        const over = hasBudget && difference > 0;
        const color = !hasBudget ? Colors.textMuted : over ? Colors.overBudget : Colors.onPace;
        const status = !hasBudget ? 'No monthly budget set' : difference === 0 ? 'At budget limit'
          : `${formatMoney(Math.abs(difference) / 100)} ${over ? 'over budget' : 'under budget'}`;
        return <View key={c.categoryId} style={styles.barRow}>
          <Row style={styles.spreadRow}>
            <Row><CategoryIcon category={categoryById(c.categoryId) ?? { id: c.categoryId }} size={28} /><Text style={styles.name}>{c.name}</Text></Row>
            {changed.has(c.categoryId) ? <Pill label="Change proposed" color={Colors.approaching} background={Colors.approachingSoft} /> : null}
          </Row>
          <Row style={styles.spreadRow}>
            <Text style={styles.name}>{formatMoney(c.spentCents / 100)} spent</Text>
            <Muted>{hasBudget ? `Monthly budget: ${formatMoney(c.budgetCents / 100)}` : 'Monthly budget: not set'}</Muted>
          </Row>
          <View accessible accessibilityLabel={`${c.name}: ${formatMoney(c.spentCents / 100)} spent. ${hasBudget ? `Monthly budget ${formatMoney(c.budgetCents / 100)}. ` : ''}${status}.`} style={styles.barContainer}>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${c.spentCents / max * 100}%`, backgroundColor: color }]} />
            </View>
            {hasBudget ? <View style={[styles.budgetMarker, { left: `${c.budgetCents / max * 100}%` }]} /> : null}
          </View>
          <Row>
            <Pill label={status} color={color} background={!hasBudget ? Colors.surfaceStrong : over ? Colors.overBudgetSoft : Colors.onPaceSoft} />
          </Row>
        </View>;
      })}
      </Card>
  </>;
}

function ReportSuggestions({ report }: { report: MonthlyReport }) {
  return <>
    <SectionHeader title="Proposed category changes" />
    <CategoryReviewPlan key={report.generatedAt} report={report} renderProposal={(proposal, index) => <ProposalCard key={index} proposal={proposal} report={report} />} />
  </>;
}

function ProposalCard({ proposal, report }: { proposal: ReportProposal; report: MonthlyReport }) {
  const [expanded, setExpanded] = useState(false);
  const names = proposal.sourceCategoryIds.map(id => report.snapshot.categories.find(c => c.categoryId === id)?.name ?? id);
  const evidence = report.snapshot.purchases.filter(p => proposal.transactionIds.includes(p.id));
  const label = { add: 'ADD CATEGORY', split: 'SPLIT CATEGORY', merge: 'MERGE CATEGORIES' }[proposal.action];
  const normalizeText = (text: string) => text.trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '').toLowerCase();
  const reason = proposal.reason.trim();
  const showReason = reason.length > 0 && !proposal.proposedCategories.some(
    category => normalizeText(category.description) === normalizeText(reason),
  );
  return <Card>
    <Row><Pill label={label} color={Colors.approaching} background={Colors.approachingSoft} /></Row>
    <Muted>{proposal.action === 'add' ? `Keep ${names.join(' + ')} and add:` : `Replace ${names.join(' + ')} with:`}</Muted>
    {proposal.proposedCategories.map((c, i) => <View key={i} style={styles.proposed}>
      <Subtitle>＋ {c.name}</Subtitle><Body>{c.description}</Body>
    </View>)}
    {showReason ? <><Divider /><Body>{reason}</Body></> : null}
    <Button label={`${expanded ? 'Hide' : 'Show'} supporting purchases (${evidence.length})`} variant="ghost"
      accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} />
    {expanded ? evidence.map(p => <Row key={p.id} style={{ justifyContent: 'space-between' }}>
      <View style={{ flex: 1 }}><Body>{p.description}</Body><Muted>{new Date(p.date).toLocaleDateString()}</Muted></View>
      <Text style={styles.name}>{formatMoney(p.amountCents / 100)}</Text>
    </Row>) : null}
  </Card>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  header: { padding: Spacing.lg, gap: Spacing.md },
  content: { padding: Spacing.lg, gap: Spacing.md },
  tabHeader: { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, backgroundColor: Colors.background },
  tabBar: { flexDirection: 'row', padding: Spacing.xs, borderRadius: Radius.pill, backgroundColor: Colors.surfaceStrong },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.xs, paddingVertical: Spacing.sm, borderRadius: Radius.pill },
  selectedTab: { backgroundColor: Colors.background },
  tabLabel: { ...font('500'), fontSize: FontSize.sm, color: Colors.textMuted, textAlign: 'center' },
  selectedTabLabel: { ...font('600'), color: Colors.text },
  pressed: { opacity: 0.7 },
  savingsGoal: { backgroundColor: Colors.onPaceSoft, borderRadius: Radius.sm, padding: Spacing.md, gap: Spacing.xs, marginBottom: Spacing.sm },
  total: { ...font('700'), fontSize: FontSize.xxl, color: Colors.text },
  name: { ...font('600'), fontSize: FontSize.md, color: Colors.text },
  body: { ...font('400'), fontSize: FontSize.md, color: Colors.text },
  barRow: { gap: Spacing.sm, marginBottom: Spacing.xl },
  spreadRow: { justifyContent: 'space-between', flexWrap: 'wrap' },
  barContainer: { height: 24, justifyContent: 'center' },
  track: { height: 14, borderRadius: Radius.pill, backgroundColor: Colors.surfaceStrong, overflow: 'hidden' },
  budgetMarker: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1, backgroundColor: Colors.text },
  bar: { height: '100%', borderRadius: Radius.pill },
  proposed: { borderLeftWidth: 3, borderLeftColor: Colors.approaching, paddingLeft: Spacing.md, gap: Spacing.xs },
});
