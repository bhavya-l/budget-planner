import { loadBudget, saveBudget } from './persistence';
import { AppState as NativeAppState, Text } from 'react-native';
import { monthlySpending, reconcileNotifications, visibleNotifications } from './notifications';
import React, { createContext, useContext, useMemo, useReducer, useEffect, useState } from 'react';

import {
  defaultSettings,
  seedCategories,
  seedGoals,
  seedRecommendations,
  seedTransactions,
} from './mockData';
import type {
  AppNotification,
  BudgetChange,
  Category,
  Goal,
  Recommendation,
  Settings,
  Transaction,
} from './types';

/** Shared reducer state; local persistence is scoped to this account-free prototype. */

export interface AppState {
  categories: Category[];
  transactions: Transaction[];
  recommendations: Recommendation[];
  notifications: AppNotification[];
  goals: Goal[];
  settings: Settings;
}

export type Action =
  | { type: 'HYDRATE'; state: AppState }
  | { type: 'RECONCILE' }
  | { type: 'UPSERT_TRANSACTION'; transaction: Transaction }
  | { type: 'DELETE_TRANSACTION'; transactionId: string }
  | { type: 'DISMISS_NOTIFICATION'; notificationId: string }
  | { type: 'SET_RECOMMENDATIONS'; recommendations: Recommendation[] }
  | { type: 'SET_TRANSACTION_CATEGORY'; transactionId: string; categoryId: string }
  | { type: 'ADD_CATEGORY'; category: Category }
  | { type: 'SET_CATEGORY_BUDGET'; categoryId: string; budget: number }
  | { type: 'APPLY_BUDGET_CHANGES'; changes: BudgetChange[] }
  | { type: 'SET_RECOMMENDATION_STATUS'; recommendationId: string; status: Recommendation['status'] }
  | { type: 'MARK_NOTIFICATION_READ'; notificationId: string }
  | { type: 'MARK_ALL_NOTIFICATIONS_READ' }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<Settings> }
  | { type: 'UPDATE_NOTIFICATION_PREFS'; patch: Partial<Settings['notifications']> }
  | { type: 'ADD_GOAL'; goal: Goal }
  | { type: 'UPDATE_GOAL'; goalId: string; patch: Partial<Goal> }
  | { type: 'RESET' };

export const initialState: AppState = {
  categories: seedCategories,
  transactions: seedTransactions,
  recommendations: seedRecommendations,
  notifications: [],
  goals: seedGoals,
  settings: defaultSettings,
};

function reduceAction(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'HYDRATE': return action.state;
    case 'RECONCILE': return state;
    case 'SET_RECOMMENDATIONS': return { ...state, recommendations: action.recommendations };
    case 'UPSERT_TRANSACTION': return { ...state, transactions: [...state.transactions.filter(t => t.id !== action.transaction.id), action.transaction] };
    case 'DELETE_TRANSACTION': return { ...state, transactions: state.transactions.filter(t => t.id !== action.transactionId) };
    case 'DISMISS_NOTIFICATION': return { ...state, notifications: state.notifications.map(n => n.id === action.notificationId ? { ...n, dismissed: true } : n) };
    case 'SET_TRANSACTION_CATEGORY':
      return {
        ...state,
        transactions: state.transactions.map((t) =>
          t.id === action.transactionId
            ? { ...t, categoryId: action.categoryId, confirmed: true, confidence: 1 }
            : t,
        ),
      };

    case 'ADD_CATEGORY':
      if (state.categories.some((c) => c.id === action.category.id)) return state;
      return { ...state, categories: [...state.categories, action.category] };

    case 'SET_CATEGORY_BUDGET':
      return {
        ...state,
        categories: state.categories.map((c) =>
          c.id === action.categoryId ? { ...c, budget: Math.max(0, action.budget) } : c,
        ),
      };

    case 'APPLY_BUDGET_CHANGES': {
      const deltaById = new Map(action.changes.map((c) => [c.categoryId, c.delta]));
      return {
        ...state,
        categories: state.categories.map((c) =>
          deltaById.has(c.id) ? { ...c, budget: Math.max(0, c.budget + (deltaById.get(c.id) ?? 0)) } : c,
        ),
      };
    }

    case 'SET_RECOMMENDATION_STATUS':
      return {
        ...state,
        recommendations: state.recommendations.map((r) =>
          r.id === action.recommendationId ? { ...r, status: action.status } : r,
        ),
      };

    case 'MARK_NOTIFICATION_READ':
      return {
        ...state,
        notifications: state.notifications.map((n) =>
          n.id === action.notificationId ? { ...n, read: true } : n,
        ),
      };

    case 'MARK_ALL_NOTIFICATIONS_READ':
      return { ...state, notifications: state.notifications.map((n) => ({ ...n, read: true })) };

    case 'UPDATE_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.patch } };

    case 'UPDATE_NOTIFICATION_PREFS':
      return {
        ...state,
        settings: {
          ...state.settings,
          notifications: { ...state.settings.notifications, ...action.patch },
        },
      };

    case 'ADD_GOAL':
      return { ...state, goals: [...state.goals, action.goal] };

    case 'UPDATE_GOAL':
      return {
        ...state,
        goals: state.goals.map((g) => (g.id === action.goalId ? { ...g, ...action.patch } : g)),
      };

    case 'RESET':
      return initialState;

    default:
      return state;
  }
}

export function reducer(state: AppState, action: Action, now = new Date()): AppState {
  const next = reduceAction(state, action);
  return { ...next, notifications: reconcileNotifications(next.notifications, next.categories,
    next.transactions, next.recommendations, next.settings.notifications, now) };
}

interface BudgetContextValue {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  /** Derived helpers used across screens. */
  spentByCategory: Record<string, number>;
  totalSpent: number;
  totalBudget: number;
  categoryById: (id: string) => Category | undefined;
}

const BudgetContext = createContext<BudgetContextValue | null>(null);

export function BudgetProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer((current: AppState, action: Action) => reducer(current, action), initialState);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  useEffect(() => {
    let active = true;
    loadBudget().then(saved => {
      if (!active) return;
      if (saved) dispatch({ type: 'HYDRATE', state: saved });
      else dispatch({ type: 'RECONCILE' });
    }).catch(() => { if (active) setStorageError('Saved data could not be loaded. Reload to retry.'); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!ready || storageError) return;
    saveBudget(state).catch(() => setStorageError('Changes could not be saved. Keep this session open and reload after storage is available.'));
  }, [ready, state, storageError]);
  useEffect(() => {
    const timer = setInterval(() => dispatch({ type: 'RECONCILE' }), 60000);
    const subscription = NativeAppState.addEventListener('change', status => {
      if (status === 'active') dispatch({ type: 'RECONCILE' });
    });
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);

  const value = useMemo<BudgetContextValue>(() => {
    const spentByCategory = monthlySpending(state.transactions, new Date());
    const totalSpent = Object.values(spentByCategory).reduce((a, b) => a + b, 0);
    const totalBudget = state.categories.reduce((a, c) => a + c.budget, 0);
    return {
      state: { ...state, notifications: visibleNotifications(state.notifications) },
      dispatch,
      spentByCategory,
      totalSpent,
      totalBudget,
      categoryById: (id) => state.categories.find((c) => c.id === id),
    };
  }, [state]);

  if (!ready) return <Text accessibilityRole="progressbar">Loading your budget...</Text>;
  return <BudgetContext.Provider value={value}>
    {storageError ? <Text accessibilityRole="alert">{storageError}</Text> : null}
    {children}
  </BudgetContext.Provider>;
}

export function useBudget(): BudgetContextValue {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error('useBudget must be used inside <BudgetProvider>');
  return ctx;
}

let idCounter = 0;
export function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}
