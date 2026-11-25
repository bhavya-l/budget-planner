import { createContext, useContext, useEffect, useRef, useState, type ComponentProps } from 'react';
import Slider from '@react-native-community/slider';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';

import { CategoryIcon } from '@/components/CategoryIcon';
import { Body, Button as BaseButton, Card, Divider, Muted, Pill, Row, Screen, Title } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { comparePlanAllocations, type PlanComparison } from '@/lib/planCalculations';
import { currentPlan as deriveCurrentPlan, type CurrentPlan, type PlanAllocation } from '@/lib/plans';
import type { CategorySnapshot } from '@/lib/categories';
import { adoptionSourceIdentity, createAdoptionReview, type AdoptionReview, type AdoptionResult } from '@/lib/whatIfAdoption';
import { centsText, createDraftSession, editDraftAmount, evaluateDraft, immutableDraftReason, rebalanceDraft, releaseDraftEdit, toggleDraftLock, type DraftSession, type DraftEvaluation } from '@/lib/whatIfDraft';
import { useBudget } from '@/lib/store';
import { useWhatIfPlans } from '@/lib/useWhatIfPlans';
import type { PersonalizedPlan, WhatIfPlansResponse } from '@/lib/whatIfPlans';
import { scenarioPreferences, type PreferenceDraft, type PreferenceDrafts } from '@/lib/whatIfPreferences';
import { buildWhatIfRecommendationInput, type WhatIfRecommendationSource } from '@/lib/whatIfRecommendationInput';

const EditingLock = createContext(false);
function Button(props: ComponentProps<typeof BaseButton>) {
  const blocked = useContext(EditingLock);
  return <BaseButton accessibilityRole="button" {...props} disabled={blocked || props.disabled} />;
}

/** Retain outdated drafts for recovery; only an explicit fresh comparison discards them. */
export default function WhatIfScreen() {
  const { state, currentPlan } = useBudget();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const liveKey = `${adoptionSourceIdentity(state)}|${timezone}|${new Date().toLocaleDateString('en-CA', { timeZone: timezone })}`;
  const latest = useRef({ state, currentPlan, timezone, liveKey });
  latest.current = { state, currentPlan, timezone, liveKey };
  const [session, setSession] = useState(() => ({ source: state as WhatIfRecommendationSource, plan: currentPlan, timezone, key: liveKey, id: 0 }));
  const restart = (snapshot?: CategorySnapshot) => {
    const current = latest.current;
    const source = snapshot ? { ...current.state, categories: snapshot.categories,
      archivedCategories: snapshot.archivedCategories ?? [], categoryRevision: snapshot.revision, categoryAppliedMonth: snapshot.appliedMonth ?? null } : current.state;
    setSession(previous => ({ source, plan: deriveCurrentPlan(source), timezone: current.timezone,
      key: `${adoptionSourceIdentity(source)}|${current.timezone}|${new Date().toLocaleDateString('en-CA', { timeZone: current.timezone })}`, id: previous.id + 1 }));
  };
  return <Comparison key={session.id} source={session.source} plan={session.plan} timezone={session.timezone}
    stale={session.key !== liveKey} onRestart={restart} />;
}

function Comparison({ source, plan, timezone, stale, onRestart }: {
  source: WhatIfRecommendationSource; plan: CurrentPlan; timezone: string; stale: boolean; onRestart: (snapshot?: CategorySnapshot) => void;
}) {
  const router = useRouter();
  const { followReviewedPlan, retryBudgetPersistence, refreshCategories, categoriesSaving } = useBudget();
  const generated = useWhatIfPlans();
  const [preferences, setPreferences] = useState<PreferenceDrafts>({});
  const [step, setStep] = useState(1);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [showDraftTools, setShowDraftTools] = useState(false);
  const insets = useSafeAreaInsets();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, DraftSession>>({});
  const [showDraft, setShowDraft] = useState(false);
  const [draftCategoryId, setDraftCategoryId] = useState(plan.allocations.find(c => c.elasticity === 'elastic')?.categoryId ?? plan.allocations[0]?.categoryId ?? '');
  const selected = generated.result?.plans.find(option => option.id === selectedId)
    ?? generated.result?.plans.find(option => option.id === generated.result?.narrative?.preferenceMatch?.planId) ?? generated.result?.plans[0];
  const narrative = generated.result?.narrative;
  const wording = narrative?.plans.find(row => row.planId === selected?.id);
  const draft = selected ? drafts[selected.id] : undefined;
  let preferenceError = '';
  try { scenarioPreferences(preferences); }
  catch (error) { preferenceError = error instanceof Error ? error.message : 'Check category preferences.'; }
  const [review, setReview] = useState<AdoptionReview | null>(null);
  const reviewRef = useRef<AdoptionReview | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [reviewDetails, setReviewDetails] = useState(false);
  const [pendingSave, setPendingSave] = useState(false);
  const pendingRef = useRef(false);
  const [adoption, setAdoption] = useState<AdoptionResult | null>(null);
  const [adoptionError, setAdoptionError] = useState('');
  const busy = pendingSave || categoriesSaving;
  const confirmed = adoption?.status === 'confirmed';
  const failed = adoption && adoption.status !== 'confirmed' ? adoption : null;
  const blocked = busy || stale || confirmed || !!failed;
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;
  const clearReview = () => { reviewRef.current = null; setReview(null); setAcknowledged(false); setAdoptionError(''); };
  useEffect(() => {
    if (stale) { generated.pause(); reviewRef.current = null; setAcknowledged(false); }
  }, [stale, generated.pause]);
  const changePreference = (id: string, value?: PreferenceDraft) => {
    if (blockedRef.current) return;
    clearReview();
    generated.invalidate(); setSelectedId(null); setDrafts({}); setShowDraft(false); setShowDetails(false);
    setPreferences(previous => {
      const next = { ...previous };
      if (value) next[id] = value; else delete next[id];
      return next;
    });
  };
  const generate = () => {
    if (blockedRef.current) return;
    clearReview();
    setSelectedId(null); setDrafts({}); setShowDraft(false); setShowDetails(false);
    void generated.generate(() => buildWhatIfRecommendationInput(source, {
      capturedAt: new Date().toISOString(), timezone, scenarioPreferences: scenarioPreferences(preferences),
    }));
  };
  const evaluated = showDraft && draft && selected ? evaluateDraft(draft, plan, selected) : null;
  const comparison = evaluated ? evaluated.comparison : selected ? comparePlanAllocations(plan, selected.allocations) : null;
  useEffect(() => { if (generated.result) setStep(2); }, [generated.result]);
  const customize = () => {
    if (!selected || blockedRef.current) return;
    clearReview();
    if (!drafts[selected.id]) setDrafts(previous => ({ ...previous, [selected.id]: createDraftSession(plan, selected) }));
    setShowDraft(true); setShowDetails(false); setShowDraftTools(false); setStep(4);
  };
  const changeDraft = (update: (value: DraftSession) => DraftSession) => {
    if (!selected || blockedRef.current) return;
    clearReview();
    setDrafts(previous => {
      const value = previous[selected.id];
      if (!value) return previous;
      return { ...previous, [selected.id]: update(value) };
    });
  };

  const makeReview = () => {
    if (!selected || !comparison) throw new Error('Finish a valid proposal or draft before reviewing.');
    return createAdoptionReview(source, showDraft && draft ? draft.draft.allocations : selected.allocations,
      generated.result!.analysis.planningInputs.scenarioPreferences, process.env.EXPO_PUBLIC_CATEGORIES_URL,
      showDraft && draft ? draft.amounts : undefined);
  };
  const prepareReview = (fromRecovery = false) => {
    if (pendingRef.current || busy || stale || confirmed || (failed && !fromRecovery)) return;
    try {
      const next = makeReview();
      reviewRef.current = next; setReview(next); setAcknowledged(false); setReviewDetails(false); setAdoption(null); setAdoptionError('');
      setStep(5);
    } catch (error) { setAdoptionError(error instanceof Error ? error.message : 'This plan cannot be reviewed.'); }
  };
  const commit = async (checkOnly = false) => {
    if (pendingRef.current || categoriesSaving || !review) return;
    if (!checkOnly) {
      if (stale || failed || reviewRef.current?.identity !== review.identity || (review.requiresAcknowledgment && !acknowledged)) return;
      try { if (makeReview().identity !== review.identity) throw new Error('The draft changed. Review it again.'); }
      catch (error) { clearReview(); setAdoptionError(error instanceof Error ? error.message : 'Review changed.'); return; }
    }
    pendingRef.current = true; setPendingSave(true); setAdoptionError('');
    try {
      const result = await followReviewedPlan(review, acknowledged, checkOnly);
      setAdoption(result);
      if (result.status === 'confirmed') {
        generated.invalidate(); setDrafts({}); setSelectedId(null); setShowDraft(false); clearReview();
      } else { reviewRef.current = null; setAcknowledged(false); }
    } catch (error) {
      reviewRef.current = null; setAcknowledged(false);
      setAdoption({ status: 'rejected', baselineUnchanged: false, message: error instanceof Error ? error.message : 'The save could not start. Review again.' });
    } finally { pendingRef.current = false; setPendingSave(false); }
  };
  const refreshAndRestart = async () => {
    if (pendingRef.current || busy) return;
    pendingRef.current = true; setPendingSave(true); setAdoptionError('');
    try { const snapshot = await refreshCategories(); onRestart(snapshot); }
    catch (error) { setAdoptionError(error instanceof Error ? error.message : 'Could not refresh saved data. Your draft was kept.'); }
    finally { pendingRef.current = false; setPendingSave(false); }
  };
  const retryLocal = async () => {
    if (pendingRef.current || busy) return;
    pendingRef.current = true; setPendingSave(true); setAdoptionError('');
    try {
      await retryBudgetPersistence();
      setAdoption(previous => previous?.status === 'confirmed' ? { ...previous, localPersistence: 'saved' } : previous);
    } catch (error) { setAdoptionError(error instanceof Error ? error.message : 'Local cache could not be saved.'); }
    finally { pendingRef.current = false; setPendingSave(false); }
  };

  const screenRef = useRef<ScrollView>(null);
  useEffect(() => { screenRef.current?.scrollTo({ x: 0, y: 0, animated: false }); },
    [step, confirmed]);

  const titles = ['Set your preferences', 'Choose a plan', 'Compare your plan', 'Customize your draft', 'Review and follow'];
  const modifiedCount = Object.keys(preferences).length;
  const back = () => {
    if (blockedRef.current || generated.loading) return;
    setShowDetails(false);
    if (step === 5) { clearReview(); setStep(showDraft ? 4 : 3); }
    else { if (step === 4) setShowDraft(false); setStep(value => Math.max(1, value - 1)); }
  };
  const continueFromPreferences = () => {
    if (generated.result) { setShowDraft(false); setStep(2); }
    else generate();
  };
  const showComparison = (reference = false) => <>
    <Button label={showDetails ? 'Hide plan details' : 'Category changes and evidence'} variant="secondary"
      accessibilityState={{ expanded: showDetails }} onPress={() => setShowDetails(value => !value)} />
    {showDetails && selected && generated.result ? <>
      {comparison ? <AllocationComparison current={plan.allocations} comparison={comparison} proposedLabel={reference ? 'Draft' : 'Proposed'} /> : null}
      <PlanEvidence selected={selected} response={generated.result} reference={reference} />
    </> : null}
  </>;

  return <EditingLock.Provider value={blocked}><View style={styles.wizard}>
    <Stack.Screen options={{ headerRight: () => <View style={styles.headerCount}><Muted>{step} of 5{confirmed ? ' · Complete' : ''}</Muted></View> }} />
    <View style={styles.progressHeader}>
      <View accessibilityRole="progressbar" accessibilityLabel={`What-if: ${titles[step - 1]}`}
        accessibilityValue={{ min: 1, max: 5, now: step }} style={styles.progressTrack}>
        {titles.map((title, index) => <View key={title} style={[styles.progressSegment, index < step && styles.progressComplete]} />)}
      </View>
    </View>
    <Screen scrollRef={screenRef} style={styles.wizardContent}>
      <Title>{confirmed ? 'You’re following this plan' : titles[step - 1]}</Title>
      {stale && !confirmed ? <Card>
        <Body>Saved inputs changed</Body><Muted>Your previous inputs and drafts are kept for reference. Refresh before starting a new comparison.</Muted>
      </Card> : null}
      {adoptionError ? <View accessibilityRole="alert"><Muted>{adoptionError}</Muted></View> : null}
      {pendingSave ? <Row><ActivityIndicator accessibilityLabel="Checking or saving the reviewed plan" /><Muted>Checking your saved plan…</Muted></Row> : null}

      {confirmed ? <Card>
        <Body>{adoption.recovered ? 'Your saved plan was verified' : 'Your current budgets are updated'}</Body>
        <Muted>Original setup, income, savings target, and personal goals are preserved.</Muted>
        {adoption.newerCachePreserved ? <Muted>A newer category update was already loaded and has been kept.</Muted> : null}
        {adoption.inputsChangedDuringSave ? <Muted>Other saved inputs changed while saving. Check your current plan before generating again.</Muted> : null}
        {adoption.localPersistence === 'failed' ? <>
          <View accessibilityRole="alert"><Muted>The backend save is confirmed, but the local cache could not be written. Do not submit the plan again.</Muted></View>
          <BaseButton label="Retry local cache saving" accessibilityRole="button" variant="secondary" disabled={busy} onPress={() => void retryLocal()} />
        </> : null}
      </Card> : <>
        {step === 1 ? <>
          <Muted>Explore a budget that fits your needs. Category preferences are optional.</Muted>
          <Row style={styles.financialInputs}>
            <View style={styles.amount}><Muted>Monthly income</Muted><Body>{formatMoney(plan.incomeCents / 100)}</Body></View>
            <View style={styles.amount}><Muted>Savings target</Muted><Body>{plan.savingsGoal ? formatMoney(plan.savingsGoal.targetCents / 100) : 'Not set'}</Body></View>
          </Row>
          <Row style={styles.spread}><Body>Category preferences</Body><Muted>Optional</Muted></Row>
          {plan.allocations.map(category => {
            const id = category.categoryId;
            const choice = preferences[id];
            const expanded = categoryId === id;
            let error = '';
            try { if (choice) scenarioPreferences({ [id]: choice }); } catch (failure) { error = failure instanceof Error ? failure.message : 'Check this amount.'; }
            return <View key={id} style={[styles.accordion, expanded && styles.accordionExpanded]}>
              <Pressable style={styles.accordionButton} accessibilityRole="button" accessibilityLabel={`Preference for ${category.name}`}
                disabled={blocked || generated.loading} accessibilityState={{ expanded, disabled: blocked || generated.loading }} onPress={() => setCategoryId(expanded ? null : id)}>
                <Row><CategoryIcon category={{ id, emoji: category.emoji }} size={24} /><Body style={styles.categoryTitle}>{category.name}</Body>
                  <Muted>{choice ? choice.action === 'increase' ? `+$${choice.amount || '…'}` : choice.action === 'protect' ? 'Protected' : 'Reduce' : category.elasticity === 'fixed' ? 'Fixed' : 'Default'}</Muted>
                  <Body>{expanded ? '⌃' : '⌄'}</Body></Row>
              </Pressable>
              {expanded ? <View style={styles.accordionBody}>
                <Row style={styles.spread}><Muted>Current monthly allocation</Muted><Body>{formatMoney(category.budgetCents / 100)}</Body></Row>
                {category.elasticity === 'fixed' ? <Muted>Fixed allocation. This stays unchanged in every plan.</Muted> : <>
                  <View accessibilityRole="radiogroup" accessibilityLabel={`Action for ${category.name}`} style={styles.actions}>
                    {(['increase', 'reduce', 'protect'] as const).map(action => <Button key={action} label={{ increase: 'Increase', reduce: 'Reduce', protect: 'Protect' }[action]}
                      style={styles.preferenceAction} variant={choice?.action === action ? 'primary' : 'secondary'}
                      accessibilityRole="radio" accessibilityState={{ checked: choice?.action === action }}
                      onPress={() => changePreference(id, { action, amount: choice?.amount ?? '' })} />)}
                  </View>
                  {choice?.action === 'increase' ? <>
                    <Muted>Additional monthly allocation ($)</Muted>
                    <TextInput accessibilityLabel={`Additional monthly dollars for ${category.name}`} keyboardType="decimal-pad" placeholder="e.g. 50.00"
                      value={choice.amount} style={styles.input} editable={!blocked && !generated.loading}
                      onChangeText={amount => changePreference(id, { action: 'increase', amount })} />
                  </> : null}
                  <Muted>{choice?.action === 'protect' ? 'Keep this budget unchanged during generation, customization, and rebalancing.'
                    : choice?.action === 'reduce' ? 'Consider this category as a funding source, within conservative reduction limits.'
                    : choice?.action === 'increase' ? 'Request more room here. Available funding may cover only part of the increase.'
                    : setupDescription(source, id)}</Muted>
                  {choice ? <Muted>This temporary choice overrides your setup preference.</Muted> : null}
                  {error ? <View accessibilityRole="alert"><Muted>{error}</Muted></View> : null}
                  <Row style={styles.spread}>
                    <Button label={choice ? 'Reset to default' : 'Using setup preference'} variant="ghost" disabled={!choice} onPress={() => changePreference(id)} />
                    <Button label="Done" variant="secondary" disabled={!!error} onPress={() => setCategoryId(null)} />
                  </Row>
                </>}
              </View> : null}
            </View>;
          })}
          {plan.allocations.length === 0 ? <Muted>Complete category setup before generating plans.</Muted> : null}
        </> : null}

        {generated.loading ? <Card><Row><ActivityIndicator accessibilityLabel="Generating personalized plans" /><Body>Preparing your plans…</Body></Row>
          <Muted>Checking allocations and preparing grounded explanations. Your saved budgets stay unchanged.</Muted></Card> : null}
        {generated.error ? <View accessibilityRole="alert"><Body>Plans could not be loaded</Body><Muted>{generated.error}</Muted></View> : null}

        {step === 2 && generated.result ? <>
          <Muted>Select an option to compare. Nothing is saved yet.</Muted>
          <View accessibilityRole="radiogroup" accessibilityLabel="Personalized plans" style={styles.stack}>
            {generated.result.plans.map(option => <View key={option.id} style={[styles.accordion, selected?.id === option.id && styles.accordionExpanded]}>
              <Button label={`${selected?.id === option.id ? '✓ ' : ''}${option.name}`} variant={selected?.id === option.id ? 'primary' : 'ghost'}
                accessibilityRole="radio" accessibilityState={{ checked: selected?.id === option.id }}
                onPress={() => { if (blockedRef.current) return; clearReview(); setSelectedId(option.id); setShowDraft(false); setShowDetails(false); }} />
              <View style={styles.accordionBody}><Muted>{generated.result!.narrative?.plans.find(p => p.planId === option.id)?.summary ?? option.summary}</Muted>
                {narrative?.preferenceMatch?.planId === option.id ? <Pill label="Closest to your preferences" /> : null}
              </View>
            </View>)}
          </View>
          {generated.result.plans.length === 0 ? <Card><Body>{outcomeTitle(generated.result.outcome)}</Body><Muted>{generated.result.explanation}</Muted></Card> : null}
        </> : null}

        {(step === 3 || step === 4) && selected ? <>
          <Body>{selected.name}{step === 4 ? ' · Unsaved draft' : ''}</Body>
          {step === 4 ? <Muted>Edits stay in memory. Original proposal explanations are reference information for the unedited plan.</Muted>
            : <Muted>{wording?.summary ?? selected.summary}</Muted>}
          {selected.evidenceBasis !== 'recorded-spending-and-preferences' ? <Muted>Limited recorded spending: this proposal relies {selected.evidenceBasis === 'allocation-and-preferences' ? 'on your budgets and preferences' : 'partly on your budgets and preferences'}.</Muted> : null}
          {comparison ? <ComparisonSummary comparison={comparison} selected={selected} evaluated={evaluated} />
            : <Card><Body>Finish your amount</Body><View accessibilityRole="alert"><Muted>{evaluated?.error}</Muted></View><Muted>Unfinished inputs are not treated as zero.</Muted></Card>}
          {step === 4 && draft && generated.result ? <>
            <DraftEditor session={draft} current={plan} proposal={selected} response={generated.result}
              categoryId={draftCategoryId} onCategory={setDraftCategoryId} onChange={changeDraft} />
            <Button label={showDraftTools ? 'Hide draft tools' : 'Rebalance or reset draft'} variant="secondary"
              accessibilityState={{ expanded: showDraftTools }} onPress={() => setShowDraftTools(value => !value)} />
            {showDraftTools ? <Card>
              <Muted>Rebalancing closes only the savings gap. Edited, locked, fixed, protected, and increase-request categories stay unchanged.</Muted>
              <Button label="Rebalance remaining categories" variant="secondary" disabled={!comparison}
                onPress={() => changeDraft(value => rebalanceDraft(value, plan, selected, generated.result!))} />
              {draft.rebalanceMessage ? <View accessibilityLiveRegion="polite"><Muted>{draft.rebalanceMessage}</Muted></View> : null}
              <Button label="Reset draft to proposal" variant="ghost" onPress={() => changeDraft(() => createDraftSession(plan, selected))} />
            </Card> : null}
          </> : null}
          {showComparison(step === 4)}
        </> : null}

        {step === 5 && review ? <>
          <Card>
            <Body>{showDraft ? 'Customized draft' : 'Selected proposal'}</Body>
            <Muted>{review.comparison.categories.filter(c => c.differenceCents !== 0).length} category changes</Muted>
            <Row style={styles.spread}><Muted>Planned monthly savings</Muted><Body>{formatMoney(review.comparison.proposed.plannedSavingsCents / 100)}</Body></Row>
            {review.comparison.proposed.targetGapCents! > 0 ? <Body>Savings shortfall: {formatMoney(review.comparison.proposed.targetGapCents! / 100)}</Body> : null}
            {review.comparison.proposed.plannedSavingsCents < 0 ? <Body>Deficit: {formatMoney(-review.comparison.proposed.plannedSavingsCents / 100)}</Body> : null}
            <Muted>These category budgets are shared: saving affects every client using this backend.</Muted>
            <Button label={reviewDetails ? 'Hide reviewed changes' : 'Show reviewed changes'} variant="ghost" accessibilityState={{ expanded: reviewDetails }} onPress={() => setReviewDetails(value => !value)} />
            {reviewDetails ? review.comparison.categories.filter(c => c.differenceCents !== 0).map(c => <Muted key={c.categoryId}>
              {review.allocations.find(a => a.categoryId === c.categoryId)?.name}: {formatMoney(c.currentCents / 100)} → {formatMoney(c.proposedCents / 100)} ({formatMoney(c.differenceCents / 100, { sign: true })})
            </Muted>) : null}
          </Card>
          {failed ? <View accessibilityRole="alert"><Body>Save needs checking</Body><Muted>{failed.message}</Muted></View> : review.requiresAcknowledgment ? <Button
            label={acknowledged ? '✓ Shortfall / deficit acknowledged' : 'Acknowledge shortfall / deficit'}
            accessibilityRole="checkbox" accessibilityState={{ checked: acknowledged }} variant="secondary"
            onPress={() => setAcknowledged(value => !value)} /> : <Muted>Your savings target is met. Review the changes before saving.</Muted>}
          <Muted>Following this plan updates current category budgets. Original setup, income, savings target, and setup preferences stay unchanged.</Muted>
        </> : null}
      </>}
    </Screen>
    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
      <View style={styles.footerInner}>
        {confirmed ? <>
          <BaseButton label="Return to home" accessibilityRole="button" disabled={busy || adoption.localPersistence === 'failed'} onPress={() => router.replace('/')} />
          <BaseButton label="Start a new comparison" accessibilityRole="button" variant="secondary" disabled={busy || adoption.localPersistence === 'failed'} onPress={() => onRestart()} />
        </>
          : failed ? <>
            <BaseButton label="Check saved plan" accessibilityRole="button" disabled={busy} onPress={() => void commit(true)} />
            {failed.baselineUnchanged && !stale ? <BaseButton label="Review changes again" accessibilityRole="button" variant="secondary" disabled={busy} onPress={() => prepareReview(true)} /> : null}
            <BaseButton label="Refresh and start over" accessibilityRole="button" variant="ghost" disabled={busy} onPress={() => void refreshAndRestart()} />
          </> : stale ? <BaseButton label="Refresh and start over" accessibilityRole="button" disabled={busy} onPress={() => void refreshAndRestart()} />
          : <>
            {step === 1 ? <Muted>{preferenceError ? 'Finish the increase amount before generating.' : modifiedCount === 0 ? 'Using your setup preferences' : `${modifiedCount} ${modifiedCount === 1 ? 'category' : 'categories'} modified`}</Muted> : null}
            <Row style={styles.footerActions}>
              {step > 1 ? <Button label="Back" variant="ghost" disabled={generated.loading} onPress={back} /> : null}
              <Button style={styles.continueButton} label={busy ? 'Saving…' : generated.loading ? 'Generating…' : step === 1 ? generated.result ? 'Continue to plans' : generated.error ? 'Retry generation' : 'Generate plans'
                : step === 2 ? 'Compare selected plan' : step === 3 ? 'Customize this plan' : step === 4 ? 'Review draft' : 'Follow this plan'}
                disabled={busy || generated.loading || (step === 1 && (!!preferenceError || plan.allocations.length === 0)) || (step === 2 && !selected)
                  || (step === 4 && !comparison) || (step === 5 && (!review || (review.requiresAcknowledgment && !acknowledged)))}
                onPress={() => {
                  if (step === 1) continueFromPreferences();
                  else if (step === 2) { setShowDraft(false); setShowDetails(false); setStep(3); }
                  else if (step === 3) customize();
                  else if (step === 4) prepareReview();
                  else void commit();
                }} />
            </Row>
            {step === 1 && modifiedCount === 0 && !generated.loading && !generated.result ? <Button label="Skip preferences" variant="ghost" disabled={plan.allocations.length === 0} onPress={generate} /> : null}
            {step === 3 ? <Button label="Skip customization · Review proposal" variant="ghost" onPress={() => prepareReview()} /> : null}
          </>}
      </View>
    </View>
  </View></EditingLock.Provider>;
}


function DraftEditor({ session, current, proposal, response, categoryId, onCategory, onChange }: {
  session: DraftSession; current: CurrentPlan; proposal: PersonalizedPlan; response: WhatIfPlansResponse;
  categoryId: string; onCategory: (id: string) => void; onChange: (update: (value: DraftSession) => DraftSession) => void;
}) {
  const blocked = useContext(EditingLock);
  const [showEditingOptions, setShowEditingOptions] = useState(false);
  const category = session.draft.allocations.find(c => c.categoryId === categoryId);
  const immutable = immutableDraftReason(categoryId, response);
  const locked = session.lockedIds.includes(categoryId);
  const edited = session.editedIds.includes(categoryId);
  const increaseRequest = response.analysis.planningInputs.scenarioPreferences.some(p => p.categoryId === categoryId && p.action === 'increase');
  const saved = current.allocations.find(c => c.categoryId === categoryId)?.budgetCents ?? 0;
  const proposed = proposal.allocations.find(c => c.categoryId === categoryId)?.budgetCents ?? 0;
  const value = category?.budgetCents ?? 0;
  const max = Math.min(Number.MAX_SAFE_INTEGER, Math.max(10000, saved * 2, proposed * 2, value));
  let invalid = false;
  try { invalid = category ? session.amounts[categoryId].trim() === '' || evaluateDraft(session, current, proposal).comparison === null : true; }
  catch { invalid = true; }
  return <Card>
    <Body>Edit one category</Body>
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <Row>{session.draft.allocations.map(c => <Button key={c.categoryId} label={c.name}
        accessibilityLabel={`Edit draft category ${c.name}`} accessibilityState={{ selected: c.categoryId === categoryId }}
        variant={c.categoryId === categoryId ? 'primary' : 'secondary'} onPress={() => onCategory(c.categoryId)} />)}</Row>
    </ScrollView>
    {category ? <>
      <AllocationName allocation={category} />
      <Muted>Saved: {formatMoney(saved / 100)} · Original proposal: {formatMoney(proposed / 100)}</Muted>
      {immutable ? <><Pill label={immutable} /><Body>{formatMoney(value / 100)}</Body>
        <Muted>This allocation is read-only and cannot be unlocked in this draft.</Muted></> : <>
        <Button label={locked ? 'Unlock draft category' : 'Lock draft category'} variant="secondary"
          accessibilityState={{ selected: locked }} onPress={() => onChange(value => toggleDraftLock(value, categoryId, response))} />
        <Muted>Monthly allocation ($)</Muted>
        <TextInput accessibilityLabel={`Draft monthly dollars for ${category.name}`} keyboardType="decimal-pad" editable={!locked && !blocked}
          value={session.amounts[categoryId]} style={styles.input}
          onChangeText={text => onChange(latest => latest.lockedIds.includes(categoryId) ? latest : editDraftAmount(latest, categoryId, text, response))} />
        <Slider accessibilityLabel={`Draft slider for ${category.name}`} minimumValue={0} maximumValue={max} step={1}
          accessibilityValue={{ min: 0, max, now: value, text: formatMoney(value / 100) }}
          value={value} disabled={locked || invalid || blocked} minimumTrackTintColor={Colors.primary} maximumTrackTintColor={Colors.border}
          thumbTintColor={Colors.primary} onValueChange={cents => {
            const rounded = Math.round(cents);
            if (Number.isSafeInteger(rounded) && rounded >= 0) onChange(latest => latest.lockedIds.includes(categoryId) ? latest
              : editDraftAmount(latest, categoryId, centsText(rounded), response));
          }} />
        {edited ? <Pill label="Your edit: kept during rebalancing" /> : null}
        <Button label={showEditingOptions ? 'Hide editing options' : 'Editing options'} variant="ghost"
          accessibilityState={{ expanded: showEditingOptions }} onPress={() => setShowEditingOptions(value => !value)} />
        {showEditingOptions ? <>
          <Muted>Slider range: $0 to {formatMoney(max / 100)}. Use the dollar field for any supported exact amount.</Muted>
          <Muted>Manual edits may differ from proposal bounds; automatic rebalancing stays within its conservative limits.</Muted>
          {edited ? <>
          {!increaseRequest ? <Button label="Allow rebalancing here" variant="ghost" disabled={locked || invalid || blocked}
            onPress={() => onChange(value => releaseDraftEdit(value, categoryId))} /> : <Muted>Increase-request categories never fund automatic cuts.</Muted>}
          </> : <Muted>Untouched amounts may participate when you explicitly rebalance.</Muted>}
        </> : null}
      </>}
    </> : <Muted>Select a category.</Muted>}
  </Card>;
}

function setupDescription(source: WhatIfRecommendationSource, categoryId: string): string {
  const goal = source.settings.monthlySavingsPlan;
  if (!goal || goal.overrides?.[categoryId] === undefined) return 'Default: this category can help fund changes within reduction limits. Protect it to keep its budget unchanged.';
  if (goal.allocationMethod !== 'income-share') return 'Older setup preferences cannot be interpreted as dollar contributions or priorities.';
  return goal.overrides[categoryId] > 0 ? 'Setup prioritizes this category for considering reductions. This is not a mandatory cut.'
    : 'Setup explicitly chose zero contribution. This is neutral, not protection.';
}
function outcomeTitle(outcome: WhatIfPlansResponse['outcome']): string {
  return { 'plans-generated': 'Plans ready', 'no-adjustment-needed': 'No adjustment needed', 'missing-income': 'Monthly income needed',
    'missing-savings-target': 'Savings target needed', 'no-feasible-adjustment': 'No adjustment within these bounds' }[outcome];
}
function ComparisonSummary({ comparison, selected, evaluated }: { comparison: PlanComparison; selected: PersonalizedPlan; evaluated: DraftEvaluation | null }) {
  const requested = evaluated ? evaluated.totalRequestedCents : selected.totalRequestedIncreaseCents;
  const fulfilled = evaluated ? evaluated.totalFulfilledCents : selected.totalFulfilledIncreaseCents;
  const unfulfilled = evaluated ? evaluated.totalUnfulfilledCents : selected.totalUnfulfilledIncreaseCents;
  const { current, proposed, additionalPlannedSavingsCents } = comparison;
  const status = proposed.targetGapCents! > 0 ? `${formatMoney(proposed.targetGapCents! / 100)} short of the savings target`
    : proposed.aboveTargetCents! > 0 ? `${formatMoney(proposed.aboveTargetCents! / 100)} above the savings target` : 'Savings target met';
  return <Card>
    <Row style={styles.amounts}>
      <View style={styles.amount}><Muted>Current planned savings</Muted><Body>{formatMoney(current.plannedSavingsCents / 100)}</Body></View>
      <View style={styles.amount}><Muted>{evaluated ? 'Draft planned savings' : 'Proposed planned savings'}</Muted><Body>{formatMoney(proposed.plannedSavingsCents / 100)}</Body></View>
    </Row>
    <Row style={styles.spread}><Muted>Change in planned savings</Muted><Body>{formatMoney(additionalPlannedSavingsCents / 100, { sign: true })}</Body></Row>
    <Body>{status}</Body>
    {requested > 0 ? <Muted>Category increases: {formatMoney(fulfilled / 100)} of {formatMoney(requested / 100)} included; {formatMoney(unfulfilled / 100)} unfulfilled.</Muted> : null}
    {evaluated && evaluated.extraIncreaseCents > 0 ? <Muted>Your draft allocates {formatMoney(evaluated.extraIncreaseCents / 100)} beyond the requested increases.</Muted> : null}
    {proposed.plannedSavingsCents < 0 ? <Muted>Spending allocations exceed income: this plan still has a deficit.</Muted> : null}
    <Muted>Planned savings are not actual or guaranteed savings.</Muted>
  </Card>;
}
function PlanEvidence({ selected, response, reference }: { selected: PersonalizedPlan; response: WhatIfPlansResponse; reference: boolean }) {
  const [showContext, setShowContext] = useState(false);
  const [showTradeoffs, setShowTradeoffs] = useState(false);
  const humanize = (line: string) => line.replace(/(-?\d+) cents\b/g, (_, cents) => formatMoney(Number(cents) / 100));
  const narrative = response.narrative?.plans.find(p => p.planId === selected.id);
  const reasons = [...new Set([
    ...(response.narrative?.preferenceMatch?.planId === selected.id ? [response.narrative.preferenceMatch.reason] : []),
    ...(narrative?.explanations ?? [selected.summary]),
  ])];
  return <Card style={styles.evidenceCard}>
    <View style={styles.evidenceSection}>
      <Body style={styles.evidenceHeading}>{reference ? 'Original proposal reference' : 'Why these changes'}</Body>
      {reference ? <Muted>This describes the original proposal. It does not validate your customized draft.</Muted> : null}
      <Muted>{reasons[0]}</Muted>
      {selected.evidenceBasis !== 'recorded-spending-and-preferences' ? <Pill label="Limited recorded history" /> : null}
      {reasons.length > 1 ? <>
        <Button label={showContext ? 'Less context' : 'More context'} variant="ghost" style={styles.evidenceToggle}
          accessibilityState={{ expanded: showContext }} onPress={() => setShowContext(value => !value)} />
        {showContext ? <EvidenceList lines={reasons.slice(1)} /> : null}
      </> : null}
    </View>

    <View style={styles.evidenceSection}>
      <Body style={styles.evidenceHeading}>What changes</Body>
      {selected.changes.map(change => <View key={change.categoryId} style={styles.evidenceCategory}>
        <Row style={styles.spread}>
          <Body style={styles.evidenceCategoryName}>{change.name}</Body>
          <Pill label={formatMoney(change.differenceCents / 100, { sign: true })} />
        </Row>
        <Body>{formatMoney(change.currentCents / 100)} → {formatMoney(change.proposedCents / 100)}</Body>
        <Muted>{humanize(change.reason)}</Muted>
        {change.evidenceIds.map(id => {
          const evidence = response.evidence.find(e => e.id === id)!;
          return <View key={id} style={styles.evidenceStats}>
            <Row style={styles.amounts}>
              <View style={styles.amount}><Muted>Prior months with purchases</Muted><Body>{evidence.observedPositiveMonthIds.length}</Body></View>
              <View style={styles.amount}><Muted>Recorded purchases</Muted><Body>{evidence.positivePurchaseCount}</Body></View>
            </Row>
            {evidence.medianPositiveMonthlyPurchasesCents === null ? <Muted>No prior-month purchase data for this category.</Muted>
              : <Row style={styles.spread}><Muted>Median monthly purchases</Muted><Body>{formatMoney(evidence.medianPositiveMonthlyPurchasesCents / 100)}</Body></Row>}
          </View>;
        })}
      </View>)}
    </View>

    {narrative?.practicalSuggestions.length ? <View style={styles.evidenceSection}>
      <Body style={styles.evidenceHeading}>Practical suggestions</Body>
      <EvidenceList lines={narrative.practicalSuggestions} />
    </View> : null}

    <View style={styles.evidenceSection}>
      <Divider />
      <Button label={showTradeoffs ? 'Hide tradeoffs and assumptions' : 'Tradeoffs and assumptions'} variant="ghost" style={styles.evidenceToggle}
        accessibilityState={{ expanded: showTradeoffs }} onPress={() => setShowTradeoffs(value => !value)} />
      {showTradeoffs ? <>
        <Body>Tradeoffs</Body><EvidenceList lines={(narrative?.tradeoffs ?? selected.tradeoffs).map(humanize)} />
        <Body>Assumptions</Body><EvidenceList lines={selected.assumptions.map(humanize)} />
      </> : null}
    </View>
  </Card>;
}
function EvidenceList({ lines }: { lines: readonly string[] }) {
  return <View style={styles.stack}>{lines.map((line, index) => <Row key={index} style={styles.evidenceBullet}>
    <Muted>•</Muted><Muted style={styles.evidenceBulletText}>{line}</Muted>
  </Row>)}</View>;
}
function AllocationName({ allocation }: { allocation: PlanAllocation }) {
  return <Row style={styles.name}><CategoryIcon category={{ id: allocation.categoryId, emoji: allocation.emoji }} size={28} />
    <View style={styles.nameText}><Body>{allocation.name}</Body><Muted>{allocation.elasticity === 'fixed' ? 'Fixed' : 'Flexible'}</Muted></View></Row>;
}
function AllocationComparison({ current, comparison, proposedLabel }: { current: readonly PlanAllocation[]; comparison: PlanComparison; proposedLabel: string }) {
  const currentTotal = comparison.current.allocatedSpendingCents;
  const proposedTotal = comparison.proposed.allocatedSpendingCents;
  return <Card>{current.map((allocation, index) => {
    const row = comparison.categories.find(c => c.categoryId === allocation.categoryId)!;
    return <View key={allocation.categoryId} style={styles.stack}>
      {index > 0 ? <Divider /> : null}<AllocationName allocation={allocation} />
      <Row style={styles.amounts}>
        <View style={styles.amount}><Muted>Current</Muted><Body>{formatMoney(row.currentCents / 100)}</Body></View>
        <View style={styles.amount}><Muted>{proposedLabel}</Muted><Body>{formatMoney(row.proposedCents / 100)}</Body></View>
        <View style={styles.amount}><Muted>Difference</Muted><Body>{row.differenceCents === 0 ? 'Unchanged' : formatMoney(row.differenceCents / 100, { sign: true })}</Body></View>
      </Row>
    </View>;
  })}
    <Divider />
    <Body>Total allocated spending</Body>
    <Row style={styles.amounts}>
      <View style={styles.amount}><Muted>Current</Muted><Body>{formatMoney(currentTotal / 100)}</Body></View>
      <View style={styles.amount}><Muted>{proposedLabel}</Muted><Body>{formatMoney(proposedTotal / 100)}</Body></View>
      <View style={styles.amount}><Muted>Difference</Muted><Body>{formatMoney((proposedTotal - currentTotal) / 100, { sign: true })}</Body></View>
    </Row>
  </Card>;
}
const styles = StyleSheet.create({
  evidenceCard: { gap: Spacing.xl },
  evidenceSection: { gap: Spacing.md },
  evidenceHeading: { fontSize: 18, lineHeight: 24 },
  evidenceCategory: { backgroundColor: Colors.background, borderRadius: Radius.sm, padding: Spacing.lg, gap: Spacing.md },
  evidenceCategoryName: { flexShrink: 1 },
  evidenceStats: { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.md, gap: Spacing.md },
  evidenceToggle: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  evidenceBullet: { alignItems: 'flex-start' },
  evidenceBulletText: { flex: 1 },
  wizard: { flex: 1, backgroundColor: Colors.background },
  headerCount: { marginRight: Spacing.md },
  wizardContent: { width: '100%', maxWidth: 860, alignSelf: 'center' },
  progressHeader: { width: '100%', maxWidth: 860, alignSelf: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, gap: Spacing.sm },
  progressTrack: { flexDirection: 'row', gap: Spacing.xs },
  progressSegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: Colors.surfaceStrong },
  progressComplete: { backgroundColor: Colors.approaching },
  financialInputs: { paddingVertical: Spacing.sm, gap: Spacing.lg },
  accordion: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, overflow: 'hidden' },
  accordionExpanded: { borderColor: Colors.approaching },
  accordionButton: { minHeight: 52, justifyContent: 'center', paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md },
  categoryTitle: { flex: 1 },
  accordionBody: { padding: Spacing.md, gap: Spacing.md },
  preferenceAction: { flex: 1, minWidth: 0, paddingHorizontal: Spacing.sm },
  footer: { borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.background, padding: Spacing.md },
  footerInner: { width: '100%', maxWidth: 828, alignSelf: 'center', gap: Spacing.sm },
  footerActions: { alignItems: 'center' },
  continueButton: { flex: 1, minWidth: 0 },
  spread: { justifyContent: 'space-between', flexWrap: 'wrap', rowGap: Spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  input: { minHeight: 44, padding: Spacing.md, borderRadius: Radius.sm, backgroundColor: Colors.background, color: Colors.text, fontSize: 16 },
  stack: { gap: Spacing.sm }, name: { flex: 1, minWidth: 140 }, nameText: { flexShrink: 1 },
  amounts: { flexWrap: 'wrap', alignItems: 'flex-start' }, amount: { flex: 1, minWidth: 90, gap: Spacing.xs },
});
