import { defaultSettings } from './defaults';
import { restorePlanFoundation } from './plans';
import type { AppState } from './store';

export const BUDGET_SCHEMA_VERSION = 2;

export function deserializeBudget(raw: string): AppState {
  const parsed = JSON.parse(raw);
  // Keep the existing key so unversioned installations are migrated in place.
  if (parsed?.schemaVersion !== undefined && parsed.schemaVersion !== BUDGET_SCHEMA_VERSION) throw new Error('Unsupported budget schema');
  const saved = (parsed?.schemaVersion === BUDGET_SCHEMA_VERSION ? parsed.state : parsed) as AppState;
  if (!saved || typeof saved !== 'object') throw new Error('Invalid saved state');
  if (!Array.isArray(saved.categories) || !Array.isArray(saved.transactions) ||
      !Array.isArray(saved.notifications) || !Array.isArray(saved.recommendations) ||
      !Array.isArray(saved.goals) || !saved.settings?.notifications ||
      (saved.archivedCategories !== undefined && !Array.isArray(saved.archivedCategories))) throw new Error('Invalid saved state');
  // Repair contributions written by the former What-if bug. Targets, balances,
  // valid contributions, transactions, budgets, and daily allowance plans are untouched.
  const goals = saved.goals.map(g => typeof g.monthlyContribution === 'number' && g.monthlyContribution < 0
    ? { ...g, monthlyContribution: 0 } : g);
  // Before daily goals existed, all persisted notifications described monthly budgets.
  return { ...saved, planFoundation: restorePlanFoundation(saved.planFoundation, saved.settings.onboarded), archivedCategories: saved.archivedCategories ?? [], categoryAppliedMonth: saved.categoryAppliedMonth ?? null, goals, notifications: saved.notifications.map(n => ({ ...n, periodType: n.periodType ?? 'monthly' })),
    settings: { ...defaultSettings, ...saved.settings,
    notifications: { ...defaultSettings.notifications, ...saved.settings.notifications } } };
}

export function serializeBudget(state: AppState): string {
  // What-if drafts are component-owned and never added to AppState.
  const { planFoundation, ...saved } = state;
  return JSON.stringify({ schemaVersion: BUDGET_SCHEMA_VERSION, state: {
    ...saved, planFoundation: restorePlanFoundation(planFoundation, state.settings.onboarded),
  } });
}
