import { resetMonthlyReportRequests, type CachedMonthlyReport } from './monthlyReport';
import { DEMO_OCTOBER_SAVINGS_PLAN, DEMO_TRANSACTION_PREFIX } from './demoPurchases';
import { generatedRecommendationIsCurrent, suggestionContext } from './recommendations';
import { resetSuggestionCache } from './suggestionCache';
import { isValidGoal } from './goalValidation';
import { getCategories, saveCategories, resetCategories, type CategorySnapshot } from './categories';
import { loadBudget, saveBudget } from './persistence';
import { AppState as NativeAppState, Text, View, Button } from 'react-native';
import { monthlySpending, reconcileNotifications, visibleNotifications } from './notifications';
import React, { createContext, useContext, useMemo, useReducer, useEffect, useState, useRef, useCallback } from 'react';

import { defaultSettings } from './defaults';
import { adoptionSourceIdentity, assertReviewCurrent, executeAdoption, type AdoptionReview, type AdoptionResult } from './whatIfAdoption';
import { captureOriginalSetup, currentPlan, initialPlanFoundation, type CurrentPlan, type PlanFoundation } from './plans';
import type {
  AppNotification,
  Category,
  Goal,
  Recommendation,
  Settings,
  Transaction,
} from './types';

/** Shared reducer state; local persistence is scoped to this account-free prototype. */

export interface AppState {
  planFoundation: PlanFoundation;
  latestMonthlyReport?: CachedMonthlyReport;
  categories: Category[];
  archivedCategories?: Category[];
  categoryAppliedMonth?: string | null;
  categoryRevision?: number;
  categoriesMigrated?: boolean;
  transactions: Transaction[];
  recommendations: Recommendation[];
  notifications: AppNotification[];
  goals: Goal[];
  /** Loaded only by DEMO; does not replace the user's savings plan. */
  demoMonthlySavingsPlan?: Settings['monthlySavingsPlan'];
  settings: Settings;
  recommendationSnapshot?: { fingerprint: string; asOf: string };
}

export type Action =
  | { type: 'CONFIRM_SETUP'; settings: Settings; snapshot: CategorySnapshot; capturedAt: string }
  | { type: 'HYDRATE'; state: AppState }
  | { type: 'RECONCILE' }
  | { type: 'SAVE_MONTHLY_REPORT'; cached: CachedMonthlyReport }
  | { type: 'UPSERT_TRANSACTION'; transaction: Transaction }
  | { type: 'LOAD_DEMO_TRANSACTIONS'; transactions: Transaction[] }
  | { type: 'DELETE_TRANSACTION'; transactionId: string }
  | { type: 'DISMISS_NOTIFICATION'; notificationId: string }
  | { type: 'SET_RECOMMENDATIONS'; recommendations: Recommendation[]; fingerprint?: string; asOf?: string }
  | { type: 'SET_TRANSACTION_CATEGORY'; transactionId: string; categoryId: string }
  | { type: 'SYNC_CATEGORIES'; snapshot: CategorySnapshot }
  | { type: 'SET_RECOMMENDATION_STATUS'; recommendationId: string; status: Recommendation['status'] }
  | { type: 'MARK_NOTIFICATION_READ'; notificationId: string }
  | { type: 'MARK_ALL_NOTIFICATIONS_READ' }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<Settings> }
  | { type: 'UPDATE_NOTIFICATION_PREFS'; patch: Partial<Settings['notifications']> }
  | { type: 'ADD_GOAL'; goal: Goal }
  | { type: 'UPDATE_GOAL'; goalId: string; patch: Partial<Goal> }
  | { type: 'RESET'; snapshot: CategorySnapshot };

export const initialState: AppState = {
  planFoundation: initialPlanFoundation(),
  categories: [],
  archivedCategories: [],
  categoryAppliedMonth: null,
  transactions: [],
  recommendations: [],
  notifications: [],
  goals: [],
  settings: defaultSettings,
};

function categoryState(snapshot: CategorySnapshot) {
  return { categories: snapshot.categories, archivedCategories: snapshot.archivedCategories ?? [],
    categoryAppliedMonth: snapshot.appliedMonth ?? null, categoryRevision: snapshot.revision, categoriesMigrated: true };
}

function reduceAction(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'CONFIRM_SETUP': {
      // An ordinary settings update cannot capture or replace historical setup.
      if (state.settings.onboarded || !action.settings.onboarded ||
          action.snapshot.revision !== state.categoryRevision ||
          JSON.stringify(action.snapshot.categories) !== JSON.stringify(state.categories)) return state;
      return { ...state, settings: action.settings,
        planFoundation: captureOriginalSetup(state.planFoundation, action.settings, action.snapshot, action.capturedAt) };
    }
    case 'HYDRATE': return action.state;
    case 'RECONCILE': return state;
    case 'SAVE_MONTHLY_REPORT': return { ...state, latestMonthlyReport: action.cached };
    case 'LOAD_DEMO_TRANSACTIONS':
      return { ...state, demoMonthlySavingsPlan: { ...DEMO_OCTOBER_SAVINGS_PLAN, overrides: {} }, transactions: [
        ...state.transactions.filter(transaction => !transaction.id.startsWith(DEMO_TRANSACTION_PREFIX)),
        ...action.transactions,
      ] };
    case 'SET_RECOMMENDATIONS': {
      const incoming = new Map(action.recommendations.map(r => [r.id, r]));
      const merged = new Map(state.recommendations.map(r => [r.id, r]));
      if (action.fingerprint) {
        for (const r of merged.values()) if (r.generated && !incoming.has(r.id)) merged.set(r.id, { ...r, resolved: true });
      }
      for (const r of incoming.values()) {
        const old = merged.get(r.id);
        merged.set(r.id, { ...r, status: old?.status ?? r.status, createdAt: old?.createdAt ?? r.createdAt });
      }
      return { ...state, recommendations: [...merged.values()],
        ...(action.fingerprint && action.asOf ? { recommendationSnapshot: { fingerprint: action.fingerprint, asOf: action.asOf } } : {}) };
    }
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

    case 'SYNC_CATEGORIES':
      return { ...state, ...categoryState(action.snapshot) };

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
      if (!isValidGoal(action.goal) || state.goals.some(g => g.id === action.goal.id)) return state;
      return { ...state, goals: [...state.goals, action.goal] };

    case 'UPDATE_GOAL': {
      const goal = state.goals.find(g => g.id === action.goalId);
      if (!goal || !isValidGoal({ ...goal, ...action.patch }) ||
          (Object.hasOwn(action.patch, 'id') && action.patch.id !== goal.id)) return state;
      return {
        ...state,
        goals: state.goals.map((g) => (g.id === action.goalId ? { ...g, ...action.patch } : g)),
      };
    }

    case 'RESET':
      return { ...initialState, ...categoryState(action.snapshot) };

    default:
      return state;
  }
}

export function reducer(state: AppState, action: Action, now = new Date()): AppState {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  if (action.type === 'SET_RECOMMENDATIONS' && action.fingerprint) {
    const current = suggestionContext(state, timezone, now);
    if (action.fingerprint !== current.fingerprint || !action.asOf || !Number.isFinite(Date.parse(action.asOf)) ||
        (state.recommendationSnapshot?.fingerprint === action.fingerprint &&
         Date.parse(action.asOf) < Date.parse(state.recommendationSnapshot.asOf))) return state;
  }
  const next = reduceAction(state, action);
  const context = suggestionContext(next, timezone, now);
  const retiredIds = new Set((next.archivedCategories ?? []).map(c => c.id));
  const updatedRecommendations = next.recommendations.map(r => !r.resolved &&
    (r.generated && !generatedRecommendationIsCurrent(r, context) || r.changes.some(change => retiredIds.has(change.categoryId)))
    ? { ...r, resolved: true } : r);
  // Notification-only reconciliation must not look like a recommendation update.
  const recommendations = updatedRecommendations.some((r, i) => r !== next.recommendations[i])
    ? updatedRecommendations : next.recommendations;
  return { ...next, recommendations, notifications: reconcileNotifications(next.notifications, next.categories,
    next.transactions, recommendations, next.settings.notifications, now) };
}

interface BudgetContextValue {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  saveCategoryList: (categories: Category[], expectedRevision?: number) => Promise<CategorySnapshot>;
  /** Read-only view derived from shared backend category cache and local settings. */
  currentPlan: CurrentPlan;
  refreshCategories: () => Promise<CategorySnapshot>;
  categoriesSaving: boolean;
  followReviewedPlan: (review: AdoptionReview, acknowledged: boolean, checkOnly?: boolean) => Promise<AdoptionResult>;
  retryBudgetPersistence: () => Promise<void>;
  resetApp: () => Promise<void>;
  /** Derived helpers used across screens. */
  spentByCategory: Record<string, number>;
  totalSpent: number;
  totalBudget: number;
  categoryById: (id: string) => Category | undefined;
}

const BudgetContext = createContext<BudgetContextValue | null>(null);

export function BudgetProvider({ children }: { children: React.ReactNode }) {
  const [state, rawDispatch] = useReducer((current: AppState, action: Action) => reducer(current, action), initialState);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const storageLoaded = useRef(false);
  const resettingRef = useRef(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');
  const dispatch = useCallback<React.Dispatch<Action>>(action => {
    if (!resettingRef.current) rawDispatch(action);
  }, []);
  const [categoryError, setCategoryError] = useState('');
  const [categoryRequests, setCategoryRequests] = useState(0);
  const categoriesRefreshing = categoryRequests > 0;
  const [categoriesSaving, setCategoriesSaving] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const saving = useRef(false);
  const refreshVersion = useRef(0);
  const endpoint = process.env.EXPO_PUBLIC_CATEGORIES_URL;
  const refreshCategories = useCallback(async () => {
    if (saving.current) throw new Error('Wait for the category save to finish.');
    const version = ++refreshVersion.current;
    setCategoryRequests(count => count + 1);
    try {
      const snapshot = await getCategories(endpoint);
      // Don't let a delayed refresh replace a save that started in the meantime.
      if (saving.current || version !== refreshVersion.current) return snapshot;
      const current = stateRef.current;
      // The backend owns the shared names and budgets. Keep the local cache on
      // failure rather than interrupting startup with a migration choice.
      const knownIds = new Set([...snapshot.categories, ...(snapshot.archivedCategories ?? [])].map(c => c.id));
      if ([...current.categories, ...(current.archivedCategories ?? [])].some(c => !knownIds.has(c.id))) {
        throw new Error('The shared list is missing saved categories. Your saved list has been kept; restore the missing category IDs on the backend and refresh.');
      }
      stateRef.current = { ...current, ...categoryState(snapshot) };
      dispatch({ type: 'SYNC_CATEGORIES', snapshot });
      setCategoryError('');
      return snapshot;
    } catch (cause) {
      if (version === refreshVersion.current) {
        setCategoryError(cause instanceof Error ? cause.message : 'Could not load categories.');
      }
      throw cause;
    } finally {
      setCategoryRequests(count => count - 1);
    }
  }, [endpoint]);
  const saveCategoryList = useCallback(async (categories: Category[], expectedRevision?: number) => {
    if (saving.current) throw new Error('A category save is already in progress.');
    const revision = expectedRevision ?? state.categoryRevision;
    if (!revision) throw new Error('Load the shared categories before saving.');
    refreshVersion.current += 1;
    saving.current = true;
    setCategoriesSaving(true);
    try {
      const snapshot = await saveCategories(endpoint, { revision, categories });
      stateRef.current = { ...stateRef.current, ...categoryState(snapshot) };
      dispatch({ type: 'SYNC_CATEGORIES', snapshot });
      setCategoryError('');
      return snapshot;
    } catch (cause) {
      setCategoryError(cause instanceof Error ? cause.message : 'Could not save categories.');
      throw cause;
    } finally {
      saving.current = false;
      setCategoriesSaving(false);
    }
  }, [endpoint, state.categoryRevision]);
  const followReviewedPlan = useCallback(async (review: AdoptionReview, acknowledged: boolean, checkOnly = false): Promise<AdoptionResult> => {
    if (saving.current || resettingRef.current) throw new Error('Another category operation is in progress. Wait before continuing.');
    if (!storageLoaded.current) throw new Error('Saved local data has not loaded. Reload before saving a plan.');
    if (review.endpoint !== endpoint) throw new Error('The backend address changed. Create a new review.');
    if (!checkOnly) {
      assertReviewCurrent(review, stateRef.current, endpoint);
      if (review.requiresAcknowledgment && !acknowledged) throw new Error('Acknowledge the savings shortfall or deficit before saving.');
    }
    saving.current = true;
    refreshVersion.current += 1;
    setCategoriesSaving(true);
    try {
      const result = await executeAdoption(review, {
        save: snapshot => saveCategories(endpoint, snapshot), read: () => getCategories(endpoint),
      }, checkOnly);
      if (result.status !== 'confirmed') return result; // Failure/recovery reads never replace local allocations.
      const inputsChangedDuringSave = adoptionSourceIdentity(stateRef.current) !== review.sourceIdentity;
      const newerCachePreserved = (stateRef.current.categoryRevision ?? 0) > result.snapshot.revision;
      let next = stateRef.current;
      if (!newerCachePreserved) {
        next = reducer(next, { type: 'SYNC_CATEGORIES', snapshot: result.snapshot });
        stateRef.current = next;
        rawDispatch({ type: 'SYNC_CATEGORIES', snapshot: result.snapshot });
      }
      setCategoryError('');
      let localPersistence: 'saved' | 'failed' = 'saved';
      try {
        // Queue after old writes. Persist the merged state, preserving unrelated local data.
        await saveBudget(next);
        setStorageError('');
      } catch {
        localPersistence = 'failed';
        setStorageError('The backend plan is confirmed, but the local cache could not be saved. Retry local cache saving; do not submit the plan again.');
      }
      return { ...result, localPersistence, newerCachePreserved, inputsChangedDuringSave };
    } finally {
      saving.current = false;
      setCategoriesSaving(false);
    }
  }, [endpoint]);
  const retryBudgetPersistence = useCallback(async () => {
    if (!storageLoaded.current || saving.current || resettingRef.current) throw new Error('Wait until local data is loaded and category operations finish.');
    await saveBudget(stateRef.current);
    setStorageError('');
  }, []);
  const resetApp = useCallback(async () => {
    if (resettingRef.current) return;
    if (saving.current) {
      setResetError('Wait for the category save to finish, then reset again.');
      return;
    }
    resettingRef.current = true;
    saving.current = true;
    refreshVersion.current += 1;
    setResetting(true);
    setResetError('');
    let fresh: AppState | undefined;
    try {
      const snapshot = await resetCategories(endpoint);
      fresh = { ...initialState, ...categoryState(snapshot) };
      resetMonthlyReportRequests();
      await resetSuggestionCache();
      // This write queues after older writes so they cannot restore the old run.
      await saveBudget(fresh);
      stateRef.current = fresh;
      rawDispatch({ type: 'RESET', snapshot });
      setStorageError('');
      setCategoryError('');
    } catch (cause) {
      if (fresh) {
        stateRef.current = fresh;
        rawDispatch({ type: 'HYDRATE', state: fresh });
        setCategoryError('');
        setStorageError('Backend reset completed, but local storage could not be fully reset. Retry Reset app before continuing.');
      }
      setResetError(cause instanceof Error ? cause.message : 'Could not reset the app. Try again.');
    } finally {
      saving.current = false;
      resettingRef.current = false;
      setResetting(false);
    }
  }, [endpoint]);
  useEffect(() => {
    let active = true;
    loadBudget().then(saved => {
      if (!active) return;
      storageLoaded.current = true;
      if (saved) { stateRef.current = saved; dispatch({ type: 'HYDRATE', state: saved }); }
      else dispatch({ type: 'RECONCILE' });
    }).catch(() => { if (active) setStorageError('Saved data could not be loaded. Reload to retry.'); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!ready || storageError || resettingRef.current) return;
    saveBudget(state).catch(() => setStorageError('Changes could not be saved. Keep this session open and reload after storage is available.'));
  }, [ready, state, storageError]);
  useEffect(() => {
    if (ready && !storageError) void refreshCategories().catch(() => {});
  }, [ready, storageError, refreshCategories]);
  useEffect(() => {
    const timer = setInterval(() => dispatch({ type: 'RECONCILE' }), 60000);
    const subscription = NativeAppState.addEventListener('change', status => {
      if (status === 'active') {
        dispatch({ type: 'RECONCILE' });
        if (ready && !saving.current) void refreshCategories().catch(() => {});
      }
    });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [ready, refreshCategories]);

  const value = useMemo<BudgetContextValue>(() => {
    const spentByCategory = monthlySpending(state.transactions, new Date());
    const totalSpent = Object.values(spentByCategory).reduce((a, b) => a + b, 0);
    const totalBudget = state.categories.reduce((a, c) => a + c.budget, 0);
    return {
      state: { ...state, notifications: visibleNotifications(state.notifications) },
      currentPlan: currentPlan(state),
      dispatch,
      saveCategoryList, refreshCategories, categoriesSaving, resetApp, followReviewedPlan, retryBudgetPersistence,
      spentByCategory,
      totalSpent,
      totalBudget,
      categoryById: (id) => state.categories.find((c) => c.id === id) ?? state.archivedCategories?.find(c => c.id === id),
    };
  }, [state, saveCategoryList, refreshCategories, categoriesSaving, resetApp, followReviewedPlan, retryBudgetPersistence]);

  if (resetting) return <Text accessibilityRole="progressbar">Resetting app…</Text>;
  if (!ready) return <Text accessibilityRole="progressbar">Loading your budget...</Text>;
  if (!state.categoryRevision) return <View style={{ padding: 24 }}>
    <Text>{categoryError || 'Loading shared categories…'}</Text>
    {resetError ? <Text accessibilityRole="alert">Reset incomplete. {resetError}</Text> : null}
    <Button title={categoriesRefreshing ? "Refreshing…" : "Retry"} disabled={categoriesRefreshing} onPress={() => void refreshCategories().catch(() => {})} />
    <Button title="Reset app completely" onPress={() => void resetApp()} />
  </View>;
  return <BudgetContext.Provider value={value}>
    {resetError ? <View><Text accessibilityRole="alert">Reset incomplete. {resetError}</Text>
      <Button title="Retry full reset" onPress={() => void resetApp()} /></View> : null}
    {storageError ? <Text accessibilityRole="alert">{storageError}</Text> : null}
    {categoryError ? <View><Text accessibilityRole="alert">Categories may be out of date. {categoryError}</Text>
      <Button title={categoriesRefreshing ? "Refreshing…" : "Refresh categories"} disabled={categoriesRefreshing || categoriesSaving} onPress={() => void refreshCategories().catch(() => {})} /></View> : null}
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
