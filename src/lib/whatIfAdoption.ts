import { ApiHttpError } from './api';
import type { CategorySnapshot } from './categories';
import { comparePlanAllocations, type PlanComparison } from './planCalculations';
import { currentPlan, type PlanAllocation } from './plans';
import type { Category } from './types';
import { allocationCents } from './whatIfPreferences';
import type { WhatIfRecommendationSource, WhatIfScenarioPreference } from './whatIfRecommendationInput';

export interface AdoptionReview {
  readonly sourceIdentity: string;
  readonly endpoint: string;
  readonly revision: number;
  readonly identity: string;
  readonly baselineCategories: readonly Category[];
  readonly categories: readonly Category[];
  readonly allocations: readonly PlanAllocation[];
  readonly protectedIds: readonly string[];
  readonly comparison: PlanComparison;
  readonly requiresAcknowledgment: boolean;
}
export type AdoptionAttempt =
  | { status: 'confirmed'; snapshot: CategorySnapshot; recovered: boolean }
  | { status: 'rejected' | 'unconfirmed'; message: string; observed?: CategorySnapshot; baselineUnchanged: boolean };
export type AdoptionResult = Exclude<AdoptionAttempt, { status: 'confirmed' }> |
  (Extract<AdoptionAttempt, { status: 'confirmed' }> & {
    localPersistence: 'saved' | 'failed'; newerCachePreserved: boolean; inputsChangedDuringSave: boolean;
  });

/** Relevant financial inputs only; notification/read-state updates do not invalidate reviews. */
export function adoptionSourceIdentity(source: WhatIfRecommendationSource): string {
  return JSON.stringify([source.categories, source.archivedCategories ?? [], source.categoryRevision,
    source.transactions, source.settings.monthlyIncome, source.settings.monthlySavingsPlan,
    source.settings.onboarded, source.planFoundation]);
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
/** The existing category API uses dollar floats. Reject amounts that would lose a cent on that wire. */
export function categoryDollars(cents: number): number {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error('Budgets must be nonnegative safe integer cents.');
  const dollars = cents / 100;
  if (allocationCents(String(dollars)) !== cents) throw new Error('This amount cannot be saved exactly by the category API. Choose a smaller supported amount.');
  return dollars;
}
export function createAdoptionReview(source: WhatIfRecommendationSource, allocations: readonly PlanAllocation[],
  preferences: readonly WhatIfScenarioPreference[], endpoint: string | undefined,
  draftAmounts?: Readonly<Record<string, string>>): AdoptionReview {
  if (!endpoint) throw new Error('Configure the category backend before saving.');
  const revision = source.categoryRevision;
  if (!revision || !Number.isSafeInteger(revision) || revision < 1 || revision >= Number.MAX_SAFE_INTEGER) throw new Error('Load a valid category revision before reviewing.');
  const baseline = currentPlan(source);
  if (new Set(preferences.map(p => p.categoryId)).size !== preferences.length || preferences.some(p =>
    !source.categories.some(c => c.id === p.categoryId) || !['increase', 'reduce', 'protect'].includes(p.action))) {
    throw new Error('Scenario preferences must reference unique active categories.');
  }
  if (allocations.length !== source.categories.length || new Set(allocations.map(c => c.categoryId)).size !== allocations.length) throw new Error('Review must contain each active category exactly once.');
  const protectedIds = preferences.filter(p => p.action === 'protect').map(p => p.categoryId);
  for (const c of allocations) {
    const base = baseline.allocations.find(row => row.categoryId === c.categoryId);
    if (!base || c.name !== base.name || c.emoji !== base.emoji || c.elasticity !== base.elasticity || c.recurring !== base.recurring) throw new Error('Category identities and metadata must stay unchanged.');
    if ((base.elasticity === 'fixed' || protectedIds.includes(c.categoryId)) && base.budgetCents !== c.budgetCents) throw new Error('Fixed and protected budgets cannot change.');
    if (draftAmounts && allocationCents(draftAmounts[c.categoryId] ?? '') !== c.budgetCents) throw new Error('Finish valid draft amounts before reviewing.');
    categoryDollars(c.budgetCents);
  }
  const comparison = comparePlanAllocations(baseline, allocations);
  if (!comparison.categories.some(c => c.differenceCents !== 0)) throw new Error('This plan already matches the saved allocations.');
  const categories = source.categories.map(c => ({ ...c, budget: categoryDollars(allocations.find(a => a.categoryId === c.id)!.budgetCents) }));
  const sourceIdentity = adoptionSourceIdentity(source);
  const identity = JSON.stringify([sourceIdentity, endpoint, revision, allocations.map(c => [c.categoryId, c.budgetCents]), protectedIds]);
  return freeze({ sourceIdentity, endpoint, revision, identity, baselineCategories: source.categories.map(c => ({ ...c })),
    categories, allocations: allocations.map(c => ({ ...c })), protectedIds, comparison,
    requiresAcknowledgment: (comparison.proposed.targetGapCents ?? 0) > 0 || comparison.proposed.plannedSavingsCents < 0 });
}

export function assertReviewCurrent(review: AdoptionReview, source: WhatIfRecommendationSource, endpoint: string | undefined): void {
  if (review.endpoint !== endpoint || review.sourceIdentity !== adoptionSourceIdentity(source) || review.revision !== source.categoryRevision) {
    throw new Error('Saved inputs changed. Refresh and review the plan again before saving.');
  }
  // Revalidate the reviewed amounts, constraints and comparison rather than trusting a mutable caller object.
  const preferences = review.protectedIds.map(categoryId => ({ categoryId, action: 'protect' as const }));
  const checked = createAdoptionReview(source, review.allocations, preferences, endpoint);
  if (checked.identity !== review.identity || JSON.stringify(checked.comparison) !== JSON.stringify(review.comparison) ||
      !categoriesMatch(review.categories, checked.categories) || !categoriesMatch(review.baselineCategories, source.categories) || checked.requiresAcknowledgment !== review.requiresAcknowledgment) {
    throw new Error('The reviewed plan changed. Create a fresh review.');
  }
}
/** Order-independent exact metadata and whole-cent comparison; no local state is changed. */
export function categoriesMatch(actual: readonly Category[], expected: readonly Category[]): boolean {
  if (actual.length !== expected.length || new Set(actual.map(c => c.id)).size !== actual.length) return false;
  try {
    return expected.every(c => {
      const found = actual.find(row => row.id === c.id);
      return found && found.name === c.name && found.emoji === c.emoji && found.elasticity === c.elasticity && found.recurring === c.recurring &&
        allocationCents(String(found.budget)) === allocationCents(String(c.budget));
    });
  } catch { return false; }
}

/** Recovery performs GET only. Never retry a PUT after an ambiguous result. */
export async function executeAdoption(review: AdoptionReview, ports: {
  save: (snapshot: CategorySnapshot) => Promise<CategorySnapshot>;
  read: () => Promise<CategorySnapshot>;
}, checkOnly = false): Promise<AdoptionAttempt> {
  let failure = '';
  if (!checkOnly) {
    try {
      const snapshot = await ports.save({ revision: review.revision, categories: review.categories.map(c => ({ ...c })) });
      if (snapshot.revision === review.revision + 1 && categoriesMatch(snapshot.categories, review.categories)) return { status: 'confirmed', snapshot, recovered: false };
      failure = 'The save response did not match the reviewed plan.';
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The save could not be confirmed.';
      if (error instanceof ApiHttpError && [400, 401, 403, 404, 405, 409, 415, 422, 429].includes(error.status)) {
        return { status: 'rejected', message, baselineUnchanged: false };
      }
      failure = message;
    }
  }
  try {
    const observed = await ports.read();
    if (observed.revision > review.revision && categoriesMatch(observed.categories, review.categories)) return { status: 'confirmed', snapshot: observed, recovered: true };
    const baselineUnchanged = observed.revision === review.revision && categoriesMatch(observed.categories, review.baselineCategories);
    return { status: 'unconfirmed', observed, baselineUnchanged,
      message: baselineUnchanged ? 'The backend still has the earlier plan. Nothing was confirmed; review the changes again before retrying.'
        : 'The backend differs from the reviewed plan. Refresh saved inputs and start a fresh comparison before retrying.' };
  } catch {
    return { status: 'unconfirmed', baselineUnchanged: false,
      message: `${failure ? `${failure} ` : ''}The backend could not be checked. The save outcome is uncertain. Check the backend before retrying; no second save was sent.` };
  }
}
