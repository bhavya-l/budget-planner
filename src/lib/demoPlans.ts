import { createWhatIfDraft, type CurrentPlan, type PlanAllocation, type WhatIfDraft } from './plans';

export interface DemoAlternative {
  readonly id: 'priorities' | 'spread' | 'small-step';
  readonly name: string;
  readonly description: string;
  readonly allocations: readonly PlanAllocation[];
}

/** UI fixtures: trial reductions from saved budgets, not another setup allocation pass. */
export function demoAlternatives(plan: CurrentPlan, preferredIds: readonly string[]): DemoAlternative[] {
  const eligible = plan.allocations.filter(c => c.elasticity === 'elastic' && c.budgetCents > 0)
    .slice().sort((a, b) => a.categoryId.localeCompare(b.categoryId));
  if (!eligible.length) return [];
  const preferred = eligible.filter(c => preferredIds.includes(c.categoryId));
  const priorityCategories = preferred.length ? preferred : eligible.slice(0, 1);
  const trial = (ids: readonly string[], percent: number) => plan.allocations.map(c => ({ ...c,
    budgetCents: ids.includes(c.categoryId) ? c.budgetCents - Math.max(1, Math.floor(c.budgetCents * percent / 100)) : c.budgetCents,
  }));
  const candidates: DemoAlternative[] = [
    { id: 'priorities', name: 'Priorities first', description: preferred.length
      ? 'Example: reduce saved budgets in your selected categories by 10%.'
      : 'No funded category preferences are available. This example reduces the first funded flexible category by 10%.',
      allocations: trial(priorityCategories.map(c => c.categoryId), 10) },
    { id: 'spread', name: 'Spread the changes',
      description: 'Example: reduce each funded flexible category by 10%, leaving fixed categories unchanged.',
      allocations: trial(eligible.map(c => c.categoryId), 10) },
    { id: 'small-step', name: 'Smaller first step',
      description: 'Example: reduce one funded flexible category by 5%, leaving the others unchanged.',
      allocations: trial(priorityCategories.slice(0, 1).map(c => c.categoryId), 5) },
  ];
  const seen = new Set<string>();
  return candidates.filter(candidate => {
    const key = JSON.stringify(candidate.allocations.map(c => [c.categoryId, c.budgetCents]));
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function createDemoDraft(plan: CurrentPlan, alternative: DemoAlternative, now = new Date()): WhatIfDraft {
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const draft = createWhatIfDraft(plan, month);
  draft.allocations = alternative.allocations.map(c => ({ ...c }));
  return draft;
}
