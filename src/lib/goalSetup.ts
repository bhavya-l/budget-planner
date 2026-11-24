import { moneyCents, type CategoryDraft } from './categorySetup';

export type GoalSetupDraft = {
  mode: 'percent' | 'amount';
  value: string;
  /** Requested contributions in dollars, taken from the single monthly target. */
  overrides: Record<string, string>;
  custom: { id: string; name: string; amount: string }[];
};
export const emptyGoalSetup = (): GoalSetupDraft => ({ mode: 'percent', value: '10', overrides: {}, custom: [] });
export function percentValue(text: string): number | null {
  const value = moneyCents(text);
  return value !== null && value <= 10000 ? value / 100 : null;
}
export function savingsTarget(draft: GoalSetupDraft, income: number): number | null {
  const value = draft.mode === 'percent' ? percentValue(draft.value) : moneyCents(draft.value);
  return value === null ? null : draft.mode === 'percent' ? Math.round(income * value / 100) : value;
}
export function goalSetupProblem(draft: GoalSetupDraft, categories: CategoryDraft[], income: number): string | null {
  if (savingsTarget(draft, income) === null) return 'Enter an amount of $0 or more, or a percentage from 0 to 100.';
  if (categories.some(c => c.elasticity === 'elastic' && draft.overrides[c.id] !== undefined && moneyCents(draft.overrides[c.id]) === null)) return 'Enter a valid category contribution.';
  if (draft.custom.some(g => !g.name.trim() || g.name.trim().length > 100 || !moneyCents(g.amount))) return 'Give each custom goal a name (up to 100 characters) and a target greater than $0.';
  return null;
}

/** Equal dollar shares, capped at each category budget; leftover cents follow category order. */
export function savingsPlan(categories: CategoryDraft[], income: number, draft: GoalSetupDraft) {
  const target = savingsTarget(draft, income) ?? 0;
  const original = categories.map(c => moneyCents(c.amount) ?? 0);
  const total = original.reduce((sum, n) => sum + n, 0);
  const existingSurplus = Math.max(0, income - total);
  const needed = Math.max(0, target - existingSurplus);
  const contributions = original.map(() => 0);
  let left = needed;
  const automatic: number[] = [];
  categories.forEach((c, i) => {
    if (c.elasticity !== 'elastic') return;
    const override = draft.overrides[c.id];
    if (override === undefined) automatic.push(i);
    else {
      contributions[i] = Math.min(original[i], left, moneyCents(override) ?? 0);
      left -= contributions[i];
    }
  });
  const preferred = needed - left;
  let active = automatic.filter(i => original[i] > 0);
  while (left > 0 && active.length) {
    const share = Math.floor(left / active.length);
    const extra = left % active.length;
    active.forEach((i, position) => {
      const amount = Math.min(original[i] - contributions[i], share + (position < extra ? 1 : 0));
      contributions[i] += amount;
      left -= amount;
    });
    active = active.filter(i => contributions[i] < original[i]);
  }
  const remaining = income - total + contributions.reduce((sum, n) => sum + n, 0);
  return {
    target, remaining, shortfall: Math.max(0, target - remaining), existingSurplus,
    needed, preferred, automaticTotal: needed - preferred - left, unallocated: left,
    contributions: Object.fromEntries(categories.map((c, i) => [c.id, contributions[i]])),
    categories: categories.map((c, i) => ({ ...c, amount: ((original[i] - contributions[i]) / 100).toFixed(2) })),
  };
}
