/** Pure budget arithmetic. All inputs/results are USD cents; no spending forecasts. */
export interface AllocationAmount {
  readonly categoryId: string;
  readonly budgetCents: number;
}
export interface PlanCalculationInput {
  readonly incomeCents: number;
  readonly savingsGoal: { readonly targetCents: number } | null;
  readonly allocations: readonly AllocationAmount[];
}
export interface PlanTotals {
  readonly allocatedSpendingCents: number;
  readonly plannedSavingsCents: number;
  /** Null means no target, distinct from an explicitly chosen zero target. */
  readonly targetGapCents: number | null;
  readonly aboveTargetCents: number | null;
}
export interface CategoryDifference {
  readonly categoryId: string;
  readonly currentCents: number;
  readonly proposedCents: number;
  readonly differenceCents: number;
}
export interface PlanComparison {
  readonly current: PlanTotals;
  readonly proposed: PlanTotals;
  readonly additionalPlannedSavingsCents: number;
  readonly categories: readonly CategoryDifference[];
}

function checkedInteger(value: number): number {
  if (!Number.isSafeInteger(value)) throw new Error('Plan arithmetic exceeds the safe integer cent range.');
  return value;
}
function money(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Plan amounts must be nonnegative safe integer cents.');
  return value;
}
function allocationAmounts(allocations: readonly AllocationAmount[]): Map<string, number> {
  const amounts = new Map<string, number>();
  for (const allocation of allocations) {
    if (typeof allocation.categoryId !== 'string' || !allocation.categoryId.trim() || amounts.has(allocation.categoryId)) {
      throw new Error('Plan categories must have unique, nonempty IDs.');
    }
    amounts.set(allocation.categoryId, money(allocation.budgetCents));
  }
  return amounts;
}

/** Budgets already include setup reductions. No contributions are subtracted here. */
export function calculatePlanTotals(plan: PlanCalculationInput): PlanTotals {
  const income = money(plan.incomeCents);
  const target = plan.savingsGoal === null ? null : money(plan.savingsGoal.targetCents);
  const amounts = allocationAmounts(plan.allocations);
  let allocated = 0;
  for (const amount of amounts.values()) allocated = checkedInteger(allocated + amount);
  const savings = checkedInteger(income - allocated);
  return {
    allocatedSpendingCents: allocated,
    plannedSavingsCents: savings,
    targetGapCents: target === null ? null : checkedInteger(Math.max(0, target - savings)),
    aboveTargetCents: target === null ? null : checkedInteger(Math.max(0, savings - target)),
  };
}

/** Compare allocations using one unchanged income and target for both plans. */
export function comparePlanAllocations(current: PlanCalculationInput,
  proposedAllocations: readonly AllocationAmount[]): PlanComparison {
  const currentTotals = calculatePlanTotals(current);
  const proposedTotals = calculatePlanTotals({ ...current, allocations: proposedAllocations });
  const before = allocationAmounts(current.allocations);
  const after = allocationAmounts(proposedAllocations);
  const ids = new Set([...before.keys(), ...after.keys()]);
  return {
    current: currentTotals,
    proposed: proposedTotals,
    additionalPlannedSavingsCents: checkedInteger(proposedTotals.plannedSavingsCents - currentTotals.plannedSavingsCents),
    categories: [...ids].map(categoryId => {
      const currentCents = before.get(categoryId) ?? 0;
      const proposedCents = after.get(categoryId) ?? 0;
      return { categoryId, currentCents, proposedCents, differenceCents: checkedInteger(proposedCents - currentCents) };
    }),
  };
}
