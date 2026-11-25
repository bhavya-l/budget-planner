import { requestJson } from './api';
import { calculatePlanTotals, comparePlanAllocations, type PlanTotals } from './planCalculations';
import type { PlanAllocation } from './plans';
import type { WhatIfRecommendationInput, WhatIfScenarioPreference, RecommendationTransaction } from './whatIfRecommendationInput';

export interface RecordedMonth {
  windowId: string; recordAvailability: 'observed' | 'no-eligible-records';
  observedTransactionCount: number; purchaseCount: number; refundCount: number;
  netSpendingCents: number | null; positivePurchaseTotalCents: number | null;
  refundTotalCents: number | null; averagePositivePurchaseCents: number | null;
}
interface ObservedDifference { fromWindowId: string; toWindowId: string; netChangeCents: number; description: string }
interface AnalysisWindow {
  id: string; kind: 'preceding-calendar-month' | 'current-partial-month';
  startAt: string; endAt: string; endInclusive: boolean; historyCompleteness: 'unknown';
}
interface CategoryAnalysis {
  category: PlanAllocation; categoryStatus: 'active' | 'archived';
  months: RecordedMonth[]; observedMonthDifferences: ObservedDifference[];
}
export interface PlansAnalysis {
  contractVersion: 1; context: WhatIfRecommendationInput['context']; sources: WhatIfRecommendationInput['sources'];
  planningInputs: Pick<WhatIfRecommendationInput, 'incomeCents' | 'savingsTargetCents' | 'currentAllocations' |
    'archivedCategories' | 'archiveAvailability' | 'setupPreferences' | 'originalSetup'> & {
      scenarioPreferences: readonly WhatIfScenarioPreference[]; preferenceMeaning: 'soft-priorities-not-ranked-or-mandatory';
    };
  historyCompleteness: 'unknown'; windows: AnalysisWindow[]; categories: CategoryAnalysis[]; overall: RecordedMonth[];
  overallObservedMonthDifferences: ObservedDifference[];
  transactions: (RecommendationTransaction & { windowId: string | null; outsideAnalysisWindow: boolean; includedInAnalysis: boolean })[];
  exclusions: { transactionId: string; reasons: ('unconfirmed' | 'unknown-category' | 'future-dated' | 'outside-analysis-window')[] }[];
  outsideAnalysisWindowIds: string[]; limitations: string[];
}
export interface PlanPolicy {
  maxReductionBps: number; limitedHistoryReductionBps: number; smallStepReductionBps: number;
  historicalFloorBps: number; smallStepObjectiveBps: number; minimumHistoricalMonths: number;
  minimumPositivePurchases: number; smallStepMaxDonors: number; allowNeutralFunding: boolean;
  surplusFunding: 'before-cuts'; increaseFunding: 'savings-target-first'; increaseDistribution: 'equal-dollar-capped';
  prioritiesFunding: 'preferred-then-neutral'; balancedFunding: 'equal-dollar-all';
}
export interface CategoryEvidence {
  id: string; categoryId: string; completeMonthRecords: RecordedMonth[]; observedPositiveMonthIds: string[];
  positivePurchaseCount: number; medianPositiveMonthlyPurchasesCents: number | null;
  sufficientHistoryForBounds: boolean; referenceMethod: 'median-positive-monthly-purchase-totals';
}
export interface CategoryChange {
  categoryId: string; name: string; currentCents: number; proposedCents: number; differenceCents: number;
  maximumReductionCents: number; reason: string; evidenceIds: string[];
}
export interface IncreaseFulfillment { categoryId: string; requestedCents: number; fulfilledCents: number; unfulfilledCents: number }
export interface PersonalizedPlan {
  id: 'priorities-first' | 'balanced-adjustments' | 'smaller-first-step'; name: string; allocations: PlanAllocation[];
  metrics: PlanTotals; additionalPlannedSavingsCents: number; changes: CategoryChange[]; increaseFulfillment: IncreaseFulfillment[];
  totalRequestedIncreaseCents: number; totalFulfilledIncreaseCents: number; totalUnfulfilledIncreaseCents: number;
  totalReductionCents: number; surplusUsedCents: number;
  evidenceBasis: 'recorded-spending-and-preferences' | 'mixed' | 'allocation-and-preferences';
  summary: string; tradeoffs: string[]; assumptions: string[];
}
export interface PlanNarrative {
  planId: string; summary: string; explanations: string[]; practicalSuggestions: string[]; tradeoffs: string[];
  categoryIds: string[]; evidenceIds: string[];
}
export interface WhatIfNarrative {
  source: 'llm' | 'fallback'; model: string | null;
  fallbackReason: 'disabled' | 'not_configured' | 'provider_unavailable' | 'timeout' | 'invalid_response' |
    'incomplete' | 'rate_limited' | 'credentials_rejected' | 'input_too_large' | 'no_plans' | null;
  plans: PlanNarrative[]; preferenceMatch: { planId: string; reason: string } | null;
}
export interface WhatIfPlansResponse {
  contractVersion: 1; analysis: PlansAnalysis; policy: PlanPolicy; currentMetrics: PlanTotals | null;
  availableSurplusCents: number | null; totalRequestedIncreaseCents: number; plans: PersonalizedPlan[];
  outcome: 'plans-generated' | 'no-adjustment-needed' | 'missing-income' | 'missing-savings-target' | 'no-feasible-adjustment';
  explanation: string; evidence: CategoryEvidence[]; limitations: string[];
  narrative: WhatIfNarrative | null;
}

type Check<T> = (v: unknown) => v is T;
const text: Check<string> = (v): v is string => typeof v === 'string';
const id: Check<string> = (v): v is string => text(v) && v.trim().length > 0;
const bool: Check<boolean> = (v): v is boolean => typeof v === 'boolean';
const signed: Check<number> = (v): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const money: Check<number> = (v): v is number => signed(v) && v >= 0;
const range = (min: number, max: number): Check<number> => (v): v is number => signed(v) && v >= min && v <= max;
const date: Check<string> = (v): v is string => text(v) && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(v) && Number.isFinite(Date.parse(v));
const literal = <T extends string | number>(...values: T[]): Check<T> => (v): v is T => values.includes(v as T);
const nullable = <T>(check: Check<T>): Check<T | null> => (v): v is T | null => v === null || check(v);
const array = <T>(check: Check<T>): Check<T[]> => (v): v is T[] => Array.isArray(v) && v.every(check);
function shape<T>(checks: { [K in keyof T]-?: Check<T[K]> }): Check<T> {
  return (v): v is T => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    const record = v as Record<string, unknown>;
    const keys = Object.keys(checks) as (keyof T & string)[];
    return Object.keys(record).length === keys.length && keys.every(key => Object.hasOwn(record, key) && checks[key](record[key]));
  };
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
const equal = <T>(expected: T): Check<T> => (v): v is T => canonical(v) === canonical(expected);
const allocation = shape<PlanAllocation>({ categoryId: id, name: id, emoji: text, elasticity: literal('fixed', 'elastic'), recurring: bool, budgetCents: money });
const totals = shape<PlanTotals>({ allocatedSpendingCents: money, plannedSavingsCents: signed, targetGapCents: money, aboveTargetCents: money });
const month = shape<RecordedMonth>({ windowId: id, recordAvailability: literal('observed', 'no-eligible-records'), observedTransactionCount: money,
  purchaseCount: money, refundCount: money, netSpendingCents: nullable(signed), positivePurchaseTotalCents: nullable(money),
  refundTotalCents: nullable(money), averagePositivePurchaseCents: nullable(money) });
const difference = shape<ObservedDifference>({ fromWindowId: id, toWindowId: id, netChangeCents: signed, description: text });
const evidence = shape<CategoryEvidence>({ id, categoryId: id, completeMonthRecords: array(month), observedPositiveMonthIds: array(id),
  positivePurchaseCount: money, medianPositiveMonthlyPurchasesCents: nullable(money), sufficientHistoryForBounds: bool,
  referenceMethod: literal('median-positive-monthly-purchase-totals') });
const change = shape<CategoryChange>({ categoryId: id, name: id, currentCents: money, proposedCents: money, differenceCents: signed,
  maximumReductionCents: money, reason: text, evidenceIds: array(id) });
const fulfillment = shape<IncreaseFulfillment>({ categoryId: id, requestedCents: money, fulfilledCents: money, unfulfilledCents: money });
const candidate = shape<PersonalizedPlan>({ id: literal('priorities-first', 'balanced-adjustments', 'smaller-first-step'), name: id,
  allocations: array(allocation), metrics: totals, additionalPlannedSavingsCents: signed, changes: array(change), increaseFulfillment: array(fulfillment),
  totalRequestedIncreaseCents: money, totalFulfilledIncreaseCents: money, totalUnfulfilledIncreaseCents: money, totalReductionCents: money,
  surplusUsedCents: money, evidenceBasis: literal('recorded-spending-and-preferences', 'mixed', 'allocation-and-preferences'),
  summary: text, tradeoffs: array(text), assumptions: array(text) });
const narrative = shape<WhatIfNarrative>({ source: literal('llm', 'fallback'), model: nullable(id),
  fallbackReason: nullable(literal('disabled', 'not_configured', 'provider_unavailable', 'timeout', 'invalid_response', 'incomplete',
    'rate_limited', 'credentials_rejected', 'input_too_large', 'no_plans')),
  plans: array(shape<PlanNarrative>({ planId: id, summary: id, explanations: array(id), practicalSuggestions: array(id), tradeoffs: array(id),
    categoryIds: array(id), evidenceIds: array(id) })), preferenceMatch: nullable(shape<{ planId: string; reason: string }>({ planId: id, reason: id })) });
const policy = shape<PlanPolicy>({ maxReductionBps: range(0, 9999), limitedHistoryReductionBps: range(0, 9999), smallStepReductionBps: range(0, 9999),
  historicalFloorBps: range(0, 10000), smallStepObjectiveBps: range(1, 10000), minimumHistoricalMonths: range(1, 3),
  minimumPositivePurchases: range(1, Number.MAX_SAFE_INTEGER), smallStepMaxDonors: range(1, Number.MAX_SAFE_INTEGER), allowNeutralFunding: bool,
  surplusFunding: literal('before-cuts'), increaseFunding: literal('savings-target-first'), increaseDistribution: literal('equal-dollar-capped'),
  prioritiesFunding: literal('preferred-then-neutral'), balancedFunding: literal('equal-dollar-all') });

function responseCheck(input: WhatIfRecommendationInput): Check<WhatIfPlansResponse> {
  const planning = shape<PlansAnalysis['planningInputs']>({ incomeCents: equal(input.incomeCents), savingsTargetCents: equal(input.savingsTargetCents),
    currentAllocations: equal(input.currentAllocations), archivedCategories: equal(input.archivedCategories), archiveAvailability: equal(input.archiveAvailability),
    setupPreferences: equal(input.setupPreferences), originalSetup: equal(input.originalSetup), scenarioPreferences: equal(input.scenarioPreferences ?? []),
    preferenceMeaning: literal('soft-priorities-not-ranked-or-mandatory') });
  const transaction = shape<PlansAnalysis['transactions'][number]>({ id, categoryId: id, categoryStatus: literal('active', 'archived', 'unknown'),
    description: text, date, amountCents: signed, confirmed: bool, analysisEligibility: literal('eligible', 'excluded'),
    exclusionReasons: array(literal('unconfirmed', 'unknown-category', 'future-dated')), windowId: nullable(id), outsideAnalysisWindow: bool, includedInAnalysis: bool });
  const analysis = shape<PlansAnalysis>({ contractVersion: literal(1), context: equal(input.context), sources: equal(input.sources), planningInputs: planning,
    historyCompleteness: literal('unknown'), windows: array(shape<AnalysisWindow>({ id, kind: literal('preceding-calendar-month', 'current-partial-month'),
      startAt: date, endAt: date, endInclusive: bool, historyCompleteness: literal('unknown') })),
    categories: array(shape<CategoryAnalysis>({ category: allocation, categoryStatus: literal('active', 'archived'), months: array(month), observedMonthDifferences: array(difference) })),
    overall: array(month), overallObservedMonthDifferences: array(difference), transactions: array(transaction),
    exclusions: array(shape<PlansAnalysis['exclusions'][number]>({ transactionId: id, reasons: array(literal('unconfirmed', 'unknown-category', 'future-dated', 'outside-analysis-window')) })),
    outsideAnalysisWindowIds: array(id), limitations: array(text) });
  return shape<WhatIfPlansResponse>({ contractVersion: literal(1), analysis, policy, currentMetrics: nullable(totals), availableSurplusCents: nullable(money),
    totalRequestedIncreaseCents: money, plans: array(candidate), outcome: literal('plans-generated', 'no-adjustment-needed', 'missing-income', 'missing-savings-target', 'no-feasible-adjustment'),
    explanation: text, evidence: array(evidence), limitations: array(text), narrative: nullable(narrative) });
}

/** Validate the full wire shape, bind it to this request, and independently verify plan amounts. */
export function parseWhatIfPlansResponse(value: unknown, input: WhatIfRecommendationInput): WhatIfPlansResponse {
  const invalid = () => { throw new Error('The plan service returned invalid or mismatched data. Generate plans again after checking the backend version.'); };
  if (!responseCheck(input)(value)) return invalid();
  const response = value;
  const assert = (condition: boolean) => { if (!condition) invalid(); };
  const unique = <T>(items: readonly T[], key: (item: T) => string) => new Set(items.map(key)).size === items.length;
  const sum = (items: number[]) => { const total = items.reduce((a, b) => a + b, 0); assert(Number.isSafeInteger(total)); return total; };
  const scenario = input.scenarioPreferences ?? [];
  const requests = scenario.filter((p): p is Extract<WhatIfScenarioPreference, { action: 'increase' }> => p.action === 'increase');
  const requested = sum(requests.map(p => p.requestedIncreaseCents));
  assert(response.totalRequestedIncreaseCents === requested && response.plans.length <= 3);
  assert((response.outcome === 'plans-generated') === (response.plans.length > 0));
  assert(unique(response.plans, p => p.id) && unique(response.evidence, e => e.id) && unique(response.evidence, e => e.categoryId));
  const wording = response.narrative;
  assert(wording !== null);
  if (!wording) return invalid();
  assert(wording.source === 'llm' ? wording.fallbackReason === null && wording.model !== null : wording.fallbackReason !== null);
  assert(wording.plans.length === response.plans.length && unique(wording.plans, p => p.planId));
  for (const explanation of wording.plans) {
    const plan = response.plans.find(p => p.id === explanation.planId);
    assert(!!plan && explanation.explanations.length > 0 && explanation.practicalSuggestions.length > 0 && explanation.tradeoffs.length > 0);
    if (!plan) return invalid();
    assert(equal(plan.changes.map(c => c.categoryId).sort())([...explanation.categoryIds].sort()));
    assert(equal([...new Set(plan.changes.flatMap(c => c.evidenceIds))].sort())([...explanation.evidenceIds].sort()));
  }
  assert(response.plans.length ? !!wording.preferenceMatch && response.plans.some(p => p.id === wording.preferenceMatch!.planId) : wording.preferenceMatch === null);
  const inputs = input.currentAllocations;
  const known = [...inputs, ...input.archivedCategories];
  assert(response.analysis.categories.length === known.length && unique(response.analysis.categories, c => c.category.categoryId));
  for (const c of response.analysis.categories) assert(known.some(expected => equal(expected)(c.category)));
  assert(response.analysis.transactions.length === input.history.transactions.length && unique(response.analysis.transactions, t => t.id));
  for (const t of response.analysis.transactions) {
    const expected = input.history.transactions.find(row => row.id === t.id);
    assert(!!expected && Object.keys(expected).every(key => equal(expected[key as keyof RecommendationTransaction])(t[key as keyof RecommendationTransaction])));
  }
  assert(response.policy.limitedHistoryReductionBps <= response.policy.maxReductionBps && response.policy.smallStepReductionBps <= response.policy.maxReductionBps);
  if (input.incomeCents === null || input.savingsTargetCents === null) {
    assert(response.plans.length === 0 && response.currentMetrics === null && response.availableSurplusCents === null);
    assert(response.outcome === (input.incomeCents === null ? 'missing-income' : 'missing-savings-target'));
    return response;
  }
  const current = { incomeCents: input.incomeCents, savingsGoal: { targetCents: input.savingsTargetCents }, allocations: inputs };
  const currentTotals = calculatePlanTotals(current);
  assert(equal(currentTotals)(response.currentMetrics) && response.availableSurplusCents === currentTotals.aboveTargetCents);
  assert(response.outcome !== 'missing-income' && response.outcome !== 'missing-savings-target');
  if (currentTotals.targetGapCents === 0 && requested === 0) assert(response.outcome === 'no-adjustment-needed');
  if (response.outcome === 'no-adjustment-needed') assert(currentTotals.targetGapCents === 0 && requested === 0);
  const seen = new Set<string>();
  for (const plan of response.plans) {
    assert(plan.allocations.length === inputs.length && unique(plan.allocations, c => c.categoryId));
    const comparison = comparePlanAllocations(current, plan.allocations);
    assert(equal(comparison.proposed)(plan.metrics) && comparison.additionalPlannedSavingsCents === plan.additionalPlannedSavingsCents);
    const changed = comparison.categories.filter(c => c.differenceCents !== 0);
    assert(changed.length > 0 && changed.length === plan.changes.length && unique(plan.changes, c => c.categoryId));
    const allocationKey = canonical(plan.allocations.map(c => [c.categoryId, c.budgetCents]).sort());
    assert(!seen.has(allocationKey)); seen.add(allocationKey);
    for (const c of plan.allocations) {
      const base = inputs.find(row => row.categoryId === c.categoryId);
      assert(!!base && equal({ ...base, budgetCents: c.budgetCents })(c));
      if (!base) return invalid();
      const instruction = scenario.find(p => p.categoryId === c.categoryId);
      const delta = c.budgetCents - base.budgetCents;
      if (base.elasticity === 'fixed' || instruction?.action === 'protect') assert(delta === 0);
      if (delta > 0) assert(instruction?.action === 'increase' && delta <= instruction.requestedIncreaseCents);
      if (instruction?.action === 'increase') assert(delta >= 0);
    }
    for (const c of plan.changes) {
      const row = changed.find(row => row.categoryId === c.categoryId);
      assert(!!row && row.currentCents === c.currentCents && row.proposedCents === c.proposedCents && row.differenceCents === c.differenceCents);
      assert(c.name === inputs.find(row => row.categoryId === c.categoryId)?.name);
      assert(c.evidenceIds.length > 0 && c.evidenceIds.every(id => response.evidence.some(e => e.id === id && e.categoryId === c.categoryId)));
      if (c.differenceCents < 0) {
        // Avoid an unsafe intermediate multiplication for large integer-cent budgets.
        const bps = response.policy.maxReductionBps;
        const ceiling = Math.floor(c.currentCents / 10000) * bps + Math.floor((c.currentCents % 10000) * bps / 10000);
        assert(-c.differenceCents <= c.maximumReductionCents && c.maximumReductionCents <= ceiling);
        if (!response.policy.allowNeutralFunding) {
          const override = scenario.find(p => p.categoryId === c.categoryId);
          const preferred = override ? override.action === 'reduce' : input.setupPreferences.status === 'available' &&
            input.setupPreferences.entries.some(p => p.categoryId === c.categoryId && p.reductionPreference === 'prioritize');
          assert(preferred);
        }
      }
    }
    assert(plan.increaseFulfillment.length === requests.length && unique(plan.increaseFulfillment, f => f.categoryId));
    for (const f of plan.increaseFulfillment) {
      const request = requests.find(row => row.categoryId === f.categoryId);
      const delta = comparison.categories.find(row => row.categoryId === f.categoryId)?.differenceCents;
      assert(!!request && f.requestedCents === request.requestedIncreaseCents && f.fulfilledCents === delta && f.unfulfilledCents === f.requestedCents - f.fulfilledCents);
    }
    const fulfilled = sum(plan.increaseFulfillment.map(f => f.fulfilledCents));
    assert(plan.totalRequestedIncreaseCents === requested && plan.totalFulfilledIncreaseCents === fulfilled && plan.totalUnfulfilledIncreaseCents === requested - fulfilled);
    assert(plan.totalReductionCents === sum(changed.filter(c => c.differenceCents < 0).map(c => -c.differenceCents)));
    assert(plan.surplusUsedCents === Math.min(currentTotals.aboveTargetCents!, fulfilled));
    assert(fulfilled === 0 || plan.metrics.targetGapCents === 0);
  }
  return response;
}

/** Same backend host as categories; this follows existing tunnel synchronization. */
export function whatIfPlansEndpoint(): string | undefined {
  const base = process.env.EXPO_PUBLIC_CATEGORIES_URL;
  try { return base ? new URL('/api/what-if/plans', base).toString() : undefined; }
  catch { return undefined; }
}
export async function requestWhatIfPlans(input: WhatIfRecommendationInput, signal?: AbortSignal): Promise<WhatIfPlansResponse> {
  const value = await requestJson(whatIfPlansEndpoint(), signal, input, { allowDevelopmentHttp: true, readErrorDetail: true, timeoutMs: 190000,
    validationErrorMessage: 'The plan inputs were rejected. Check your preferences and make sure the backend is up to date.' });
  return parseWhatIfPlansResponse(value, input);
}
