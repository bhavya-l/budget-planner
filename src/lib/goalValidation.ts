import type { Goal } from './types';

/** Match the backend's finite, nonnegative financial amount range. */
export const isGoalAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1_000_000_000_000;

export function isValidGoal(goal: Goal): boolean {
  return typeof goal.id === 'string' && !!goal.id.trim() && goal.id.length <= 200 &&
    typeof goal.name === 'string' && !!goal.name.trim() &&
    isGoalAmount(goal.target) && isGoalAmount(goal.saved) && isGoalAmount(goal.monthlyContribution);
}
