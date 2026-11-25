import { restorePlanFoundation, type OriginalSetup, type PlanAllocation } from './plans';
import type { AppState } from './store';
import type { Category } from './types';

export type CategoryReferenceStatus = 'active' | 'archived' | 'unknown';
/** Temporary scenario instructions; no ranking, persistence, or changes to setup. */
export type WhatIfScenarioPreference =
  | { readonly categoryId: string; readonly action: 'increase'; readonly requestedIncreaseCents: number }
  | { readonly categoryId: string; readonly action: 'reduce' | 'protect' };
export interface RecommendationPreference {
  readonly categoryId: string;
  readonly categoryStatus: CategoryReferenceStatus;
  /** Exact stored numeric value: dollars only when semantics is income-share-dollars. */
  readonly recordedValue: number;
  readonly contributionCents: number | null;
  /** Soft consideration priority, never a cut limit, mandate, or ordered ranking. */
  readonly reductionPreference: 'prioritize' | 'explicit-zero' | 'uninterpreted';
}
export type RecommendationPreferences =
  | { readonly status: 'missing'; readonly reason: 'no-savings-plan' | 'no-preference-record'; readonly entries: readonly RecommendationPreference[] }
  | { readonly status: 'available'; readonly semantics: 'income-share-dollars'; readonly entries: readonly RecommendationPreference[] }
  | { readonly status: 'ambiguous'; readonly semantics: 'legacy-percentage'; readonly reason: 'percentage-basis-not-recorded'; readonly entries: readonly RecommendationPreference[] }
  | { readonly status: 'unsupported'; readonly allocationMethod: string; readonly entries: readonly RecommendationPreference[] };

export type TransactionExclusion = 'unconfirmed' | 'unknown-category' | 'future-dated';
export interface RecommendationTransaction {
  readonly id: string;
  readonly categoryId: string;
  readonly categoryStatus: CategoryReferenceStatus;
  readonly description: string;
  /** Original offset-aware ISO timestamp, without rewriting its calendar date. */
  readonly date: string;
  /** Signed USD cents: refunds remain negative. */
  readonly amountCents: number;
  readonly confirmed: boolean;
  readonly analysisEligibility: 'eligible' | 'excluded';
  readonly exclusionReasons: readonly TransactionExclusion[];
}
export interface WhatIfRecommendationInput {
  readonly contractVersion: 1;
  readonly scenarioPreferences?: readonly WhatIfScenarioPreference[];
  readonly context: {
    readonly capturedAt: string;
    readonly timezone: string;
    readonly categoryRevision: number | null;
    readonly setupConfirmed: boolean;
  };
  readonly sources: {
    readonly allocations: 'backend-category-cache';
    readonly financesAndPreferences: 'local-settings';
    readonly transactions: 'local-transactions';
    readonly originalSetup: 'local-plan-foundation';
  };
  /** Null means absent from the supplied settings. Zero is a recorded value.
   * setupConfirmed distinguishes a fresh installation's defaults from confirmed setup. */
  readonly incomeCents: number | null;
  readonly savingsTargetCents: number | null;
  /** Final saved budgets already include setup reductions. Never subtract preferences again. */
  readonly currentAllocations: readonly PlanAllocation[];
  readonly archivedCategories: readonly PlanAllocation[];
  readonly archiveAvailability: 'recorded' | 'not-recorded';
  readonly setupPreferences: RecommendationPreferences;
  /** Historical reference only; never fills missing current settings or category mappings. */
  readonly originalSetup: OriginalSetup;
  readonly history: {
    /** The local prototype cannot establish that every purchase has been entered. */
    readonly completeness: 'unknown';
    readonly analysisWindow: null;
    readonly transactions: readonly RecommendationTransaction[];
  };
}

/** Accept the existing store state directly, without importing the React store at runtime. */
export type WhatIfRecommendationSource = Pick<AppState, 'categories' | 'settings' | 'transactions'> &
  Partial<Pick<AppState, 'archivedCategories' | 'categoryRevision' | 'planFoundation'>>;
export interface RecommendationInputContext {
  readonly capturedAt: string;
  readonly timezone: string;
  readonly scenarioPreferences?: readonly WhatIfScenarioPreference[];
}

function fail(message: string): never {
  throw new Error(`Invalid What-if recommendation input: ${message}`);
}
function identifier(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !value.trim()) fail(`${field} must be a nonempty string.`);
}
function nonnegative(value: unknown, field: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) fail(`${field} must be finite and nonnegative.`);
}
function toCents(value: unknown, field: string, signed = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || (!signed && value < 0)) fail(`${field} is not a valid monetary amount.`);
  const scaled = value * 100;
  const result = Math.round(scaled);
  // Tolerate binary floating-point noise (e.g. 0.1 + 0.2), not fractional cents.
  if (!Number.isSafeInteger(result) || Math.abs(scaled - result) > 0.000001) fail(`${field} must convert to safe whole cents.`);
  return result === 0 ? 0 : result;
}
function timestamp(value: unknown, field: string): number {
  if (typeof value !== 'string') return fail(`${field} must be an ISO timestamp.`);
  const parts = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!parts) return fail(`${field} must include an ISO date, time, and UTC offset.`);
  const [, yearText, monthText, dayText] = parts;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const parsed = Date.parse(value);
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1] || !Number.isFinite(parsed)) fail(`${field} is not a valid date.`);
  return parsed;
}
function detachAndFreeze<T>(value: T): T {
  // The output contract consists solely of validated JSON values.
  const copy = JSON.parse(JSON.stringify(value)) as T;
  const freeze = (item: unknown): void => {
    if (item && typeof item === 'object') {
      Object.values(item).forEach(freeze);
      Object.freeze(item);
    }
  };
  freeze(copy);
  return copy;
}

/**
 * On-demand adapter for future analysis. Call buildWhatIfRecommendationInput(state,
 * { capturedAt, timezone }) with an explicit clock/timezone at the call site.
 * No clock reads, storage writes, API calls, filtering windows, or plan generation.
 *
 * Authority: active/archived categories and revision are the shared backend's
 * cached response. Income, target, explicit overrides and transactions are local.
 * The frozen original is a local historical reference, not current authority.
 * Confirmed known-category entries at/before capture are eligible (including
 * archived categories and refunds). All other entries remain with exclusion
 * reasons. Unknown IDs are never mapped using names or the original snapshot.
 */
export function buildWhatIfRecommendationInput(state: WhatIfRecommendationSource,
  context: RecommendationInputContext): WhatIfRecommendationInput {
  const capturedMs = timestamp(context.capturedAt, 'capturedAt');
  identifier(context.timezone, 'timezone');
  try { new Intl.DateTimeFormat('en-US', { timeZone: context.timezone }); }
  catch { fail('timezone is not supported.'); }
  const revision = state.categoryRevision ?? null;
  if (revision !== null && (!Number.isSafeInteger(revision) || revision < 1)) fail('categoryRevision must be a positive safe integer.');
  if (typeof state.settings.onboarded !== 'boolean') fail('setup confirmation must be a boolean.');

  const categoryStatus = new Map<string, CategoryReferenceStatus>();
  const mapCategories = (categories: readonly Category[], status: 'active' | 'archived'): PlanAllocation[] => {
    if (!Array.isArray(categories)) return fail(`${status} categories must be an array.`);
    return categories.map(c => {
      identifier(c.id, 'category ID');
      identifier(c.name, 'category name');
      if (categoryStatus.has(c.id)) fail('category IDs must be unique across active and archived lists.');
      if (typeof c.emoji !== 'string' || typeof c.recurring !== 'boolean' ||
          (c.elasticity !== 'fixed' && c.elasticity !== 'elastic')) fail('category metadata is invalid.');
      categoryStatus.set(c.id, status);
      return { categoryId: c.id, name: c.name, emoji: c.emoji, elasticity: c.elasticity,
        recurring: c.recurring, budgetCents: toCents(c.budget, 'category budget') };
    });
  };
  const currentAllocations = mapCategories(state.categories, 'active');
  const scenarioPreferences = context.scenarioPreferences;
  if (scenarioPreferences !== undefined) {
    if (!Array.isArray(scenarioPreferences)) fail('scenario preferences must be an array.');
    const seen = new Set<string>();
    for (const preference of scenarioPreferences) {
      identifier(preference.categoryId, 'scenario category ID');
      if (seen.has(preference.categoryId)) fail('scenario instructions must be unique and nonconflicting.');
      seen.add(preference.categoryId);
      const category = currentAllocations.find(c => c.categoryId === preference.categoryId);
      if (!category) fail('scenario preferences must reference active categories.');
      if (!['increase', 'reduce', 'protect'].includes(preference.action)) fail('unknown scenario action.');
      if (category.elasticity === 'fixed' && preference.action !== 'protect') fail('fixed categories cannot be increased or reduced.');
      if (preference.action === 'increase' && (!Number.isSafeInteger(preference.requestedIncreaseCents) || preference.requestedIncreaseCents <= 0)) {
        fail('requested increases must be positive safe integer cents.');
      }
      const keys = preference.action === 'increase' ? ['categoryId', 'action', 'requestedIncreaseCents'] : ['categoryId', 'action'];
      if (Object.keys(preference).some(key => !keys.includes(key))) fail('unexpected scenario preference fields.');
    }
  }
  const archivedCategories = mapCategories(state.archivedCategories ?? [], 'archived');
  const statusOf = (id: string) => categoryStatus.get(id) ?? 'unknown';
  const goal = state.settings.monthlySavingsPlan;
  const incomeCents = state.settings.monthlyIncome == null ? null : toCents(state.settings.monthlyIncome, 'income');
  const savingsTargetCents = goal?.target == null ? null : toCents(goal.target, 'savings target');

  let setupPreferences: RecommendationPreferences;
  if (!goal || goal.overrides === undefined) {
    setupPreferences = { status: 'missing', reason: goal ? 'no-preference-record' : 'no-savings-plan', entries: [] };
  } else {
    if (!goal.overrides || typeof goal.overrides !== 'object' || Array.isArray(goal.overrides)) fail('preferences must be a category-value record.');
    const method: unknown = goal.allocationMethod;
    if (method !== undefined && typeof method !== 'string') fail('allocation method must be a string when present.');
    const entries = Object.entries(goal.overrides).map(([categoryId, value]): RecommendationPreference => {
      identifier(categoryId, 'preference category ID');
      nonnegative(value, 'preference value');
      if (method === undefined && value > 100) fail('legacy percentage preferences must be between 0 and 100.');
      const contributionCents = method === 'income-share' ? toCents(value, 'preference contribution') : null;
      return { categoryId, categoryStatus: statusOf(categoryId), recordedValue: value, contributionCents,
        reductionPreference: contributionCents === null ? 'uninterpreted' : contributionCents > 0 ? 'prioritize' : 'explicit-zero' };
    });
    if (method === 'income-share') setupPreferences = { status: 'available', semantics: 'income-share-dollars', entries };
    else if (method === undefined) setupPreferences = { status: 'ambiguous', semantics: 'legacy-percentage', reason: 'percentage-basis-not-recorded', entries };
    else setupPreferences = { status: 'unsupported', allocationMethod: method as string, entries };
  }

  if (!Array.isArray(state.transactions)) fail('transactions must be an array.');
  const transactionIds = new Set<string>();
  const transactions = state.transactions.map((t): RecommendationTransaction => {
    identifier(t.id, 'transaction ID');
    identifier(t.categoryId, 'transaction category ID');
    if (transactionIds.has(t.id)) fail('transaction IDs must be unique.');
    transactionIds.add(t.id);
    if (typeof t.description !== 'string' || typeof t.confirmed !== 'boolean') fail('transaction metadata is invalid.');
    const transactionMs = timestamp(t.date, 'transaction date');
    const categoryStatus = statusOf(t.categoryId);
    const exclusionReasons: TransactionExclusion[] = [];
    if (!t.confirmed) exclusionReasons.push('unconfirmed');
    if (categoryStatus === 'unknown') exclusionReasons.push('unknown-category');
    if (transactionMs > capturedMs) exclusionReasons.push('future-dated');
    return { id: t.id, categoryId: t.categoryId, categoryStatus, description: t.description,
      date: t.date, amountCents: toCents(t.amount, 'transaction amount', true), confirmed: t.confirmed,
      analysisEligibility: exclusionReasons.length ? 'excluded' : 'eligible', exclusionReasons };
  });
  const originalSetup = restorePlanFoundation(state.planFoundation, state.settings.onboarded).originalSetup;
  return detachAndFreeze({ contractVersion: 1,
    ...(scenarioPreferences === undefined ? {} : { scenarioPreferences }), context: { capturedAt: context.capturedAt,
    timezone: context.timezone, categoryRevision: revision, setupConfirmed: state.settings.onboarded },
    sources: { allocations: 'backend-category-cache', financesAndPreferences: 'local-settings',
      transactions: 'local-transactions', originalSetup: 'local-plan-foundation' },
    incomeCents, savingsTargetCents, currentAllocations, archivedCategories,
    archiveAvailability: state.archivedCategories === undefined ? 'not-recorded' : 'recorded',
    setupPreferences, originalSetup,
    history: { completeness: 'unknown', analysisWindow: null, transactions } });
}
