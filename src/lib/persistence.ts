import AsyncStorage from '@react-native-async-storage/async-storage';
import { defaultSettings } from './defaults';
import type { AppState } from './store';

// No accounts exist yet. Replace this namespace with an authenticated user ID
// and switch/clear in-memory state on account changes when identity is added.
const STORAGE_KEY = 'budget-planner:local-demo:v1';
let pendingWrite: Promise<void> = Promise.resolve();

export async function loadBudget(): Promise<AppState | null> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  const saved = JSON.parse(raw) as AppState;
  if (!Array.isArray(saved.categories) || !Array.isArray(saved.transactions) ||
      !Array.isArray(saved.notifications) || !Array.isArray(saved.recommendations) ||
      !Array.isArray(saved.goals) || !saved.settings?.notifications ||
      (saved.archivedCategories !== undefined && !Array.isArray(saved.archivedCategories))) throw new Error('Invalid saved state');
  // Repair contributions written by the former What-if bug. Targets, balances,
  // valid contributions, transactions, budgets, and daily allowance plans are untouched.
  const goals = saved.goals.map(g => typeof g.monthlyContribution === 'number' && g.monthlyContribution < 0
    ? { ...g, monthlyContribution: 0 } : g);
  // Before daily goals existed, all persisted notifications described monthly budgets.
  return { ...saved, archivedCategories: saved.archivedCategories ?? [], categoryAppliedMonth: saved.categoryAppliedMonth ?? null, goals, notifications: saved.notifications.map(n => ({ ...n, periodType: n.periodType ?? 'monthly' })),
    settings: { ...defaultSettings, ...saved.settings,
    notifications: { ...defaultSettings.notifications, ...saved.settings.notifications } } };
}

export function saveBudget(state: AppState): Promise<void> {
  const snapshot = JSON.stringify(state);
  pendingWrite = pendingWrite.catch(() => {}).then(() => AsyncStorage.setItem(STORAGE_KEY, snapshot));
  return pendingWrite;
}
