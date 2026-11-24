/**
 * Core domain types for the Budget Visualizer skeleton.
 *
 * The shapes here mirror the concepts in the Phase 1 report:
 *  - Categories are either "fixed" (recurring, non-negotiable) or "elastic"
 *    (discretionary / flexible). The what-if engine only moves elastic budgets.
 *  - Transactions carry the confidence the categorizer had when it labelled them
 *    so the UI can decide whether to auto-save or ask the user to confirm.
 *  - Recommendations always carry a plain-language "why" so the system can
 *    explain itself (explainability requirement).
 *  - Notifications are reserved for meaningful events (approaching a limit,
 *    a shift in habits, a new recommendation) rather than constant pings.
 */

export type Elasticity = 'fixed' | 'elastic';

export interface Category {
  id: string;
  name: string;
  emoji: string;
  /** Planned monthly budget for this category. */
  budget: number;
  elasticity: Elasticity;
  /** True when the system has learned this is a recurring payment. */
  recurring: boolean;
}

export interface Transaction {
  id: string;
  /** The raw one-line description typed by the user. */
  description: string;
  amount: number;
  categoryId: string;
  /** ISO date string. */
  date: string;
  /** 0..1 — how confident the categorizer was. */
  confidence: number;
  /** True once the user has confirmed or corrected the category. */
  confirmed: boolean;
}

export type RecommendationStatus = 'open' | 'accepted' | 'dismissed';
export type NotificationPeriodType = 'daily' | 'monthly';

export interface BudgetChange {
  categoryId: string;
  /** Positive = increase budget, negative = decrease. */
  delta: number;
}

export interface Recommendation {
  id: string;
  title: string;
  /** One-sentence summary shown on the dashboard. */
  summary: string;
  /** Plain-language explanation of why this was suggested. */
  why: string;
  /** Data points the explanation is based on. */
  evidence: string[];
  /** Budget changes applied if the user accepts. */
  changes: BudgetChange[];
  status: RecommendationStatus;
  createdAt: string;
  /** Supplied only by a service with verified evidence; absent in demo seeds. */
  notificationKind?: 'recommendation' | 'habit';
  /** Explicit notification grouping; older suggestions belong to the monthly plan. */
  periodType?: NotificationPeriodType;
  categoryId?: string;
  priority?: number;
  practicalSuggestion?: string;
  /** Retired items remain as status tombstones rather than being regenerated as open. */
  resolved?: boolean;
  /** Provenance used to retire advice when its verified inputs or date change. */
  generated?: {
    categoryFingerprint: string;
    localDate: string;
    timezone: string;
    periodStart: string;
    periodEnd: string;
    recommendationType: string;
    verifiedCandidate: Record<string, unknown>;
    source: 'llm' | 'fallback';
    fallbackReason: string | null;
  };
}

export type NotificationType = 'limit' | 'habit' | 'recommendation' | 'summary';

export interface AppNotification {
  id: string;
  type: NotificationType;
  periodType: NotificationPeriodType;
  title: string;
  body: string;
  date: string;
  read: boolean;
  dismissed?: boolean;
  resolved?: boolean;
  priority?: number;
  categoryId?: string;
  recommendationId?: string;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  /** How much the current plan sets aside each month. */
  monthlyContribution: number;
}

export interface NotificationPrefs {
  dailyGoals: boolean;
  monthlyBudget: boolean;
  approachingLimit: boolean;
  approachingLimitThreshold: number;
  habitChanges: boolean;
  recommendations: boolean;
  weeklySummary: boolean;
}

export interface Settings {
  onboarded: boolean;
  monthlyIncome: number;
  /** Setup savings target; reductions are already included in the saved category budgets. */
  monthlySavingsPlan?: {
    month: string;
    /** Income when this monthly plan was confirmed; absent in older saved plans. */
    incomeCents?: number;
    target: number;
    mode: 'percent' | 'amount';
    value: number;
    /** Legacy records omit this and used percentage cuts; income-share overrides are dollars. */
    allocationMethod?: 'income-share';
    overrides: Record<string, number>;
  };
  /**
   * Transactions categorized at or above this confidence are saved
   * automatically; below it the user is asked to confirm.
   */
  confidenceThreshold: number;
  notifications: NotificationPrefs;
}
