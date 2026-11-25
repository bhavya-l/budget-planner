import type { Category, Settings } from './types';
import type { CategorySnapshot } from './categories';

/** All plan money is integer USD cents. Month is local YYYY-MM, not a UTC instant. */
export type PlanMonth = `${number}-${number}`;
export interface PlanAllocation {
  readonly categoryId: string;
  /** Historical display metadata survives renames/retirement/deletion. */
  readonly name: string;
  readonly emoji: string;
  readonly elasticity: Category['elasticity'];
  readonly recurring: boolean;
  readonly budgetCents: number;
}
export interface OriginalSetupSnapshot {
  readonly capturedAt: string;
  readonly effectiveMonth: PlanMonth;
  readonly categoryRevision: number;
  readonly incomeCents: number;
  readonly savingsTargetCents: number;
  readonly savingsMode: 'percent' | 'amount';
  /** Percentage points for percent mode; cents for amount mode. */
  readonly savingsValue: number;
  /** Explicit setup choices, including zero. Not an inferred priority ranking. */
  readonly preferences: readonly { readonly categoryId: string; readonly contributionCents: number }[];
  /** Final saved allocations already include setup reductions. */
  readonly allocations: readonly PlanAllocation[];
}
export type OriginalSetup =
  | { readonly status: 'pending' }
  | { readonly status: 'unavailable'; readonly reason: 'legacy-data' }
  | { readonly status: 'captured'; readonly snapshot: OriginalSetupSnapshot };
export interface PlanFoundation {
  readonly schemaVersion: 1;
  readonly originalSetup: OriginalSetup;
}
export interface CurrentPlan {
  readonly provenance: 'shared-category-cache';
  readonly categoryRevision: number | null;
  /** Backend allocations have no effective month; do not infer it from the goal month. */
  readonly effectiveMonth: null;
  readonly incomeCents: number;
  readonly savingsGoal: { readonly effectiveMonth: PlanMonth; readonly targetCents: number } | null;
  readonly allocations: readonly PlanAllocation[];
}
export interface WhatIfDraft {
  readonly provenance: 'current-plan-copy';
  readonly baseCategoryRevision: number | null;
  /** Explicit planning month, not a claim about when backend budgets took effect. */
  readonly planningMonth: PlanMonth;
  readonly incomeCents: number;
  readonly savingsGoal: CurrentPlan['savingsGoal'];
  allocations: { categoryId: string; name: string; emoji: string; elasticity: Category['elasticity']; recurring: boolean; budgetCents: number }[];
}

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
export function initialPlanFoundation(onboarded = false): PlanFoundation {
  return freeze({ schemaVersion: 1, originalSetup: onboarded
    ? { status: 'unavailable', reason: 'legacy-data' } : { status: 'pending' } });
}
export function cents(dollars: number): number {
  const result = Math.round(dollars * 100);
  if (!Number.isFinite(dollars) || dollars < 0 || !Number.isSafeInteger(result)) throw new Error('Invalid plan amount');
  return result;
}
function month(value: string): PlanMonth {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new Error('Invalid plan month');
  return value as PlanMonth;
}
function allocations(categories: readonly Category[]): PlanAllocation[] {
  return categories.map(c => ({ categoryId: c.id, name: c.name, emoji: c.emoji,
    elasticity: c.elasticity, recurring: c.recurring, budgetCents: cents(c.budget) }));
}

/** Called only with the successful category-save response from onboarding. */
export function captureOriginalSetup(existing: PlanFoundation, settings: Settings,
  saved: CategorySnapshot, capturedAt: string): PlanFoundation {
  if (existing.originalSetup.status !== 'pending') return existing;
  const goal = settings.monthlySavingsPlan;
  if (!settings.onboarded || !goal || goal.allocationMethod !== 'income-share') throw new Error('Incomplete setup plan');
  return restorePlanFoundation({ schemaVersion: 1, originalSetup: { status: 'captured', snapshot: {
    capturedAt, effectiveMonth: month(goal.month), categoryRevision: saved.revision,
    incomeCents: cents(settings.monthlyIncome), savingsTargetCents: cents(goal.target),
    savingsMode: goal.mode, savingsValue: goal.mode === 'percent' ? goal.value : cents(goal.value),
    preferences: Object.entries(goal.overrides).map(([categoryId, amount]) => ({ categoryId, contributionCents: cents(amount) })),
    allocations: allocations(saved.categories),
  } } }, true);
}

/** Derived on demand: state.categories is only a cache of the backend, never a second plan store. */
export function currentPlan(state: { categories: Category[]; categoryRevision?: number; settings: Settings }): CurrentPlan {
  const goal = state.settings.monthlySavingsPlan;
  return freeze({ provenance: 'shared-category-cache', categoryRevision: state.categoryRevision ?? null,
    effectiveMonth: null, incomeCents: cents(state.settings.monthlyIncome),
    savingsGoal: goal ? { effectiveMonth: month(goal.month), targetCents: cents(goal.target) } : null,
    allocations: allocations(state.categories) });
}
export function createWhatIfDraft(plan: CurrentPlan, planningMonth: string): WhatIfDraft {
  return { provenance: 'current-plan-copy', baseCategoryRevision: plan.categoryRevision,
    planningMonth: month(planningMonth), incomeCents: plan.incomeCents,
    savingsGoal: plan.savingsGoal ? { ...plan.savingsGoal } : null,
    allocations: plan.allocations.map(c => ({ ...c })) };
}

/** Validate the storage boundary and restore runtime immutability after JSON parsing. */
export function restorePlanFoundation(value: unknown, onboarded: boolean): PlanFoundation {
  if (value === undefined) return initialPlanFoundation(onboarded);
  const invalid = () => { throw new Error('Invalid saved plan foundation'); };
  if (!value || typeof value !== 'object') return invalid();
  const p = value as PlanFoundation;
  if (p.schemaVersion !== 1 || !p.originalSetup) return invalid();
  const o = p.originalSetup;
  if (o.status === 'pending') return initialPlanFoundation(onboarded);
  if (o.status === 'unavailable' && o.reason === 'legacy-data') return initialPlanFoundation(true);
  if (o.status !== 'captured' || !o.snapshot) return invalid();
  const s = o.snapshot;
  const amount = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  if (typeof s.capturedAt !== 'string' || !Number.isFinite(Date.parse(s.capturedAt)) ||
      typeof s.effectiveMonth !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(s.effectiveMonth) ||
      !amount(s.categoryRevision) || s.categoryRevision < 1 || !amount(s.incomeCents) || !amount(s.savingsTargetCents) ||
      !(s.savingsMode === 'amount' ? amount(s.savingsValue) : s.savingsMode === 'percent' &&
        Number.isFinite(s.savingsValue) && s.savingsValue >= 0 && s.savingsValue <= 100) ||
      !Array.isArray(s.allocations) || !s.allocations.every(c => c && typeof c.categoryId === 'string' && c.categoryId.length > 0 &&
        typeof c.name === 'string' && typeof c.emoji === 'string' && typeof c.recurring === 'boolean' &&
        (c.elasticity === 'fixed' || c.elasticity === 'elastic') && amount(c.budgetCents)) ||
      new Set(s.allocations.map(c => c.categoryId)).size !== s.allocations.length ||
      !Array.isArray(s.preferences) || !s.preferences.every(c => c && typeof c.categoryId === 'string' &&
        s.allocations.some(a => a.categoryId === c.categoryId) && amount(c.contributionCents)) ||
      new Set(s.preferences.map(c => c.categoryId)).size !== s.preferences.length) return invalid();
  // Detach even callers' nested objects, then freeze the complete historical value.
  return freeze(JSON.parse(JSON.stringify(p)) as PlanFoundation);
}
