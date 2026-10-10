import React, { createContext, useContext, useMemo, useReducer } from 'react';

import {
  defaultSettings,
  seedCategories,
  seedGoals,
  seedNotifications,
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

/**
 * Minimal in-memory app state. No persistence yet — this is a UI skeleton.
 * Swap the reducer for API calls / a query cache when the backend exists.
 */

export interface AppState {
  categories: Category[];
  transactions: Transaction[];
  recommendations: Recommendation[];
  notifications: AppNotification[];
  goals: Goal[];
  settings: Settings;
}

type Action =
  | { type: 'ADD_TRANSACTION'; transaction: Transaction }
  | { type: 'SET_TRANSACTION_CATEGORY'; transactionId: string; categoryId: string }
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

const initialState: AppState = {
  categories: seedCategories,
  transactions: seedTransactions,
  recommendations: seedRecommendations,
  notifications: seedNotifications,
  goals: seedGoals,
  settings: defaultSettings,
};

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'ADD_TRANSACTION':
      return { ...state, transactions: [action.transaction, ...state.transactions] };

    case 'SET_TRANSACTION_CATEGORY':
      return {
        ...state,
        transactions: state.transactions.map((t) =>
          t.id === action.transactionId
            ? { ...t, categoryId: action.categoryId, confirmed: true, confidence: 1 }
            : t,
        ),
      };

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
  const [state, dispatch] = useReducer(reducer, initialState);

  const value = useMemo<BudgetContextValue>(() => {
    const spentByCategory: Record<string, number> = {};
    for (const t of state.transactions) {
      spentByCategory[t.categoryId] = (spentByCategory[t.categoryId] ?? 0) + t.amount;
    }
    const totalSpent = Object.values(spentByCategory).reduce((a, b) => a + b, 0);
    const totalBudget = state.categories.reduce((a, c) => a + c.budget, 0);
    return {
      state,
      dispatch,
      spentByCategory,
      totalSpent,
      totalBudget,
      categoryById: (id) => state.categories.find((c) => c.id === id),
    };
  }, [state]);

  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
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
