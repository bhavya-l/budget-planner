import { comparePlanAllocations, type PlanComparison } from './planCalculations';
import { createWhatIfDraft, type CurrentPlan, type WhatIfDraft } from './plans';
import type { IncreaseFulfillment, PersonalizedPlan, WhatIfPlansResponse } from './whatIfPlans';
import { allocationCents } from './whatIfPreferences';

export interface DraftSession {
  readonly draft: WhatIfDraft;
  readonly amounts: Readonly<Record<string, string>>;
  readonly editedIds: readonly string[];
  readonly lockedIds: readonly string[];
  readonly rebalanceMessage: string;
}
export interface DraftEvaluation {
  comparison: PlanComparison | null;
  error: string;
  fulfillment: IncreaseFulfillment[];
  totalRequestedCents: number;
  totalFulfilledCents: number;
  totalUnfulfilledCents: number;
  extraIncreaseCents: number;
}
export function centsText(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}
export function createDraftSession(current: CurrentPlan, proposal: PersonalizedPlan, now = new Date()): DraftSession {
  const draft = createWhatIfDraft(current, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  draft.allocations = proposal.allocations.map(c => ({ ...c }));
  return { draft, amounts: Object.fromEntries(draft.allocations.map(c => [c.categoryId, centsText(c.budgetCents)])),
    editedIds: [], lockedIds: [], rebalanceMessage: '' };
}
/** These constraints cannot be removed with temporary draft locks. */
export function immutableDraftReason(id: string, response: WhatIfPlansResponse): string | null {
  if (response.analysis.planningInputs.currentAllocations.find(c => c.categoryId === id)?.elasticity === 'fixed') return 'Fixed in saved plan';
  if (response.analysis.planningInputs.scenarioPreferences.some(p => p.categoryId === id && p.action === 'protect')) return 'Protected for this scenario';
  return null;
}
export function editDraftAmount(session: DraftSession, id: string, text: string, response: WhatIfPlansResponse): DraftSession {
  if (!session.draft.allocations.some(c => c.categoryId === id)) throw new Error('Unknown draft category.');
  if (immutableDraftReason(id, response) || session.lockedIds.includes(id)) throw new Error('This draft allocation is locked.');
  let parsed: number | undefined;
  try { parsed = allocationCents(text); } catch { /* Preserve unfinished input, never replace it with zero. */ }
  return { ...session, amounts: { ...session.amounts, [id]: text }, editedIds: [...new Set([...session.editedIds, id])], rebalanceMessage: '',
    draft: { ...session.draft, allocations: session.draft.allocations.map(c => ({ ...c,
      budgetCents: c.categoryId === id && parsed !== undefined ? parsed : c.budgetCents })) } };
}
export function toggleDraftLock(session: DraftSession, id: string, response: WhatIfPlansResponse): DraftSession {
  if (!session.draft.allocations.some(c => c.categoryId === id) || immutableDraftReason(id, response)) throw new Error('Fixed and protected categories cannot be unlocked here.');
  return { ...session, rebalanceMessage: '', lockedIds: session.lockedIds.includes(id)
    ? session.lockedIds.filter(key => key !== id) : [...session.lockedIds, id] };
}
export function releaseDraftEdit(session: DraftSession, id: string): DraftSession {
  return { ...session, editedIds: session.editedIds.filter(key => key !== id), rebalanceMessage: '' };
}

/** Derive ALL displayed totals from the current draft, not from proposal metrics. */
export function evaluateDraft(session: DraftSession, current: CurrentPlan, proposal: PersonalizedPlan): DraftEvaluation {
  const empty: DraftEvaluation = { comparison: null, error: '', fulfillment: [], totalRequestedCents: 0,
    totalFulfilledCents: 0, totalUnfulfilledCents: 0, extraIncreaseCents: 0 };
  try {
    for (const c of session.draft.allocations) {
      try {
        if (allocationCents(session.amounts[c.categoryId]) !== c.budgetCents) throw new Error('Amount does not match draft.');
      } catch { throw new Error(`${c.name}: finish a valid nonnegative dollar amount with up to two decimal places.`); }
    }
    const comparison = comparePlanAllocations(current, session.draft.allocations);
    const fulfillment = proposal.increaseFulfillment.map(request => {
      const delta = comparison.categories.find(c => c.categoryId === request.categoryId)?.differenceCents ?? 0;
      const fulfilled = Math.min(request.requestedCents, Math.max(0, delta));
      return { categoryId: request.categoryId, requestedCents: request.requestedCents,
        fulfilledCents: fulfilled, unfulfilledCents: request.requestedCents - fulfilled };
    });
    const totalRequestedCents = fulfillment.reduce((sum, f) => sum + f.requestedCents, 0);
    const totalFulfilledCents = fulfillment.reduce((sum, f) => sum + f.fulfilledCents, 0);
    const extraIncreaseCents = fulfillment.reduce((sum, f) => sum + Math.max(0,
      (comparison.categories.find(c => c.categoryId === f.categoryId)?.differenceCents ?? 0) - f.requestedCents), 0);
    if (![totalRequestedCents, totalFulfilledCents, extraIncreaseCents].every(Number.isSafeInteger)) throw new Error('Increase totals exceed the safe integer cent range.');
    return { comparison, error: '', fulfillment, totalRequestedCents, totalFulfilledCents,
      totalUnfulfilledCents: totalRequestedCents - totalFulfilledCents, extraIncreaseCents };
  } catch (error) { return { ...empty, error: error instanceof Error ? error.message : 'Draft amounts could not be calculated.' }; }
}

/** Integer basis-point multiplication without an unsafe value * bps intermediate. */
function floorBps(value: number, bps: number): number {
  return Math.floor(value / 10000) * bps + Math.floor((value % 10000) * bps / 10000);
}
function ceilBps(value: number, bps: number): number {
  return floorBps(value, bps) + (((value % 10000) * bps) % 10000 > 0 ? 1 : 0);
}
function shares(capacities: Record<string, number>, budget: number): Record<string, number> {
  const result = Object.fromEntries(Object.keys(capacities).map(id => [id, 0]));
  let remaining = Math.min(budget, Object.values(capacities).reduce((a, b) => a + b, 0));
  let active = Object.keys(capacities).filter(id => capacities[id] > 0).sort();
  while (remaining > 0 && active.length) {
    const share = Math.floor(remaining / active.length), extra = remaining % active.length;
    const saturated = active.filter(id => capacities[id] <= share);
    if (saturated.length) {
      for (const id of saturated) { result[id] = capacities[id]; remaining -= capacities[id]; }
      active = active.filter(id => !saturated.includes(id));
    } else { active.forEach((id, index) => { result[id] = share + (index < extra ? 1 : 0); }); break; }
  }
  return result;
}

/** Explicit local action: close only the savings gap, never silently fill increases.
 * Manual edits/locks and increase-request categories are excluded. Floors are
 * anchored to saved budgets + returned historical evidence, so clicks do not
 * compound percentage cuts. Strategy/policy still bound eligible untouched cuts.
 */
export function rebalanceDraft(session: DraftSession, current: CurrentPlan, proposal: PersonalizedPlan,
  response: WhatIfPlansResponse): DraftSession {
  const evaluated = evaluateDraft(session, current, proposal);
  if (!evaluated.comparison) return { ...session, rebalanceMessage: 'Finish valid amounts before rebalancing.' };
  const gap = evaluated.comparison.proposed.targetGapCents;
  if (gap === null) return { ...session, rebalanceMessage: 'A savings target is needed to rebalance.' };
  if (gap === 0) return { ...session, rebalanceMessage: 'No rebalancing needed: the savings target is already met.' };
  const inputs = response.analysis.planningInputs, policy = response.policy;
  const preferred = new Set(inputs.setupPreferences.status === 'available'
    ? inputs.setupPreferences.entries.filter(p => p.reductionPreference === 'prioritize').map(p => p.categoryId) : []);
  for (const p of inputs.scenarioPreferences) { preferred.delete(p.categoryId); if (p.action === 'reduce') preferred.add(p.categoryId); }
  const capacities: Record<string, number> = {};
  for (const c of session.draft.allocations) {
    const id = c.categoryId;
    if (immutableDraftReason(id, response) || session.editedIds.includes(id) || session.lockedIds.includes(id) ||
        inputs.scenarioPreferences.some(p => p.categoryId === id && p.action === 'increase') ||
        (!policy.allowNeutralFunding && !preferred.has(id))) continue;
    const baseline = current.allocations.find(row => row.categoryId === id)!;
    const evidence = response.evidence.find(e => e.categoryId === id)!;
    let bps = evidence.sufficientHistoryForBounds ? policy.maxReductionBps : policy.limitedHistoryReductionBps;
    if (proposal.id === 'smaller-first-step') bps = Math.min(bps, policy.smallStepReductionBps);
    let floor = baseline.budgetCents - floorBps(baseline.budgetCents, bps);
    if (evidence.sufficientHistoryForBounds && evidence.medianPositiveMonthlyPurchasesCents !== null) {
      floor = Math.max(floor, ceilBps(evidence.medianPositiveMonthlyPurchasesCents, policy.historicalFloorBps));
    }
    capacities[id] = Math.max(0, c.budgetCents - Math.max(floor, c.budgetCents > 0 ? 1 : 0));
  }
  if (proposal.id === 'smaller-first-step') {
    const allowed = Object.keys(capacities).sort((a, b) => Number(preferred.has(b)) - Number(preferred.has(a)) || capacities[b] - capacities[a] || a.localeCompare(b))
      .slice(0, policy.smallStepMaxDonors);
    for (const id of Object.keys(capacities)) if (!allowed.includes(id)) delete capacities[id];
  }
  let remaining = gap;
  const cuts: Record<string, number> = {};
  const tiers = proposal.id === 'priorities-first' ? [true, false] : [null];
  for (const tier of tiers) {
    const eligible = Object.fromEntries(Object.entries(capacities).filter(([id]) => tier === null || preferred.has(id) === tier));
    const chosen = shares(eligible, remaining);
    Object.assign(cuts, chosen);
    remaining -= Object.values(chosen).reduce((a, b) => a + b, 0);
  }
  const allocations = session.draft.allocations.map(c => ({ ...c, budgetCents: c.budgetCents - (cuts[c.categoryId] ?? 0) }));
  return { ...session, draft: { ...session.draft, allocations },
    amounts: Object.fromEntries(allocations.map(c => [c.categoryId, session.editedIds.includes(c.categoryId) ? session.amounts[c.categoryId] : centsText(c.budgetCents)])),
    rebalanceMessage: remaining > 0 ? `Bounded adjustments leave a savings gap of ${centsText(remaining)} dollars. Edits and locks were preserved.`
      : 'Rebalanced eligible untouched categories to meet the savings target. Edits and locks were preserved.' };
}
