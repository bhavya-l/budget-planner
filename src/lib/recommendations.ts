/** HTTP contract and stable financial context for shared recommendations. */
import { requestJson } from './api';
import type { Category, Goal, Recommendation, Transaction } from './types';

export interface FinancialSnapshot { categories: Category[]; transactions: Transaction[]; goals: Goal[]; archivedCategories?: Category[] }

/** Retired entries stay in local history; current advice concerns active budgets only. */
export function recommendationSnapshot(snapshot: FinancialSnapshot): FinancialSnapshot {
  const activeIds = new Set(snapshot.categories.map(c => c.id));
  const retiredIds = new Set((snapshot.archivedCategories ?? []).filter(c => !activeIds.has(c.id)).map(c => c.id));
  return { categories: snapshot.categories, transactions: snapshot.transactions.filter(t => !retiredIds.has(t.categoryId)), goals: snapshot.goals };
}
export interface SuggestionContext {
  fingerprint: string; timezone: string; localDate: string; periodStart: string; periodEnd: string;
  categoryKeys: Record<string, string>; categoryNames: Record<string, string>;
}
type TargetStatus = 'ready' | 'budget_exhausted' | 'missing_budget' | 'zero_budget' | 'fixed_expense' | 'incomplete_history' | 'missing_target';
export interface DailyAllowancePlan {
  localDate: string; timezone: string; periodStart: string; periodEnd: string; daysIncludingToday: number;
  targets: { categoryId: string; budgetAtStartOfDay: string | null; spentBeforeToday: string;
    openingRemainingBudget: string | null; dailyAllowance: string | null; status: TargetStatus }[];
}
export interface GeneratedAdvice {
  id: string; categoryId: string; categoryName: string; scope: 'daily' | 'monthly';
  recommendationType: string; priority: 'low' | 'medium' | 'high'; periodStart: string; periodEnd: string;
  title: string; summary: string; explanation: string; practicalSuggestion: string; evidence: string[];
  verifiedCandidate: Record<string, unknown>; daysRemaining: number;
  source: 'llm' | 'fallback'; fallbackReason: string | null;
}
export interface RecommendationResponse {
  asOf: string; timezone: string; recommendations: GeneratedAdvice[]; dailyAllowancePlan: DailyAllowancePlan;
}

export const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const date = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const money = (v: unknown): v is string => typeof v === 'string' && /^-?\d+\.\d{2}$/.test(v) && Number.isFinite(Number(v));
const optionalMoney = (v: unknown) => v === null || money(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const timestamp = (v: unknown): v is string => typeof v === 'string' && /T.*(Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
const reasons = ['not_configured', 'timeout', 'rate_limited', 'credentials_rejected', 'provider_unavailable', 'invalid_response', 'refused', 'incomplete'];

export function localDateAt(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (name: string) => parts.find(p => p.type === name)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function suggestionContext(snapshot: FinancialSnapshot, timezone: string, now = new Date()): SuggestionContext {
  snapshot = recommendationSnapshot(snapshot);
  const localDate = localDateAt(now, timezone);
  const periodStart = `${localDate.slice(0, 7)}-01`;
  const periodEnd = new Date(Date.UTC(Number(localDate.slice(0, 4)), Number(localDate.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const sorted = <T extends { id: string }>(items: T[]) => [...items].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const goals = sorted(snapshot.goals).map(g => ({ id: g.id, name: g.name, target: g.target, saved: g.saved, monthlyContribution: g.monthlyContribution }));
  const transactions = sorted(snapshot.transactions).filter(t => {
    const day = date(t.date) ? t.date : Number.isFinite(Date.parse(t.date)) ? localDateAt(new Date(t.date), timezone) : '';
    return !day || (day >= periodStart && day <= localDate && (date(t.date) || Date.parse(t.date) <= now.getTime()));
  }).map(t => ({ id: t.id, categoryId: t.categoryId, amount: t.amount, date: t.date }));
  const categoryKeys: Record<string, string> = Object.create(null);
  const categoryNames: Record<string, string> = Object.create(null);
  for (const c of sorted(snapshot.categories)) {
    categoryNames[c.id] = c.name;
    categoryKeys[c.id] = JSON.stringify({ category: { id: c.id, name: c.name, budget: c.budget, elasticity: c.elasticity, recurring: c.recurring },
      transactions: transactions.filter(t => t.categoryId === c.id), goals, timezone, periodStart });
  }
  // Canonical JSON is an exact fingerprint (no hash collisions). Array order,
  // descriptions, confidence, and notification settings do not drive advice.
  const fingerprint = JSON.stringify({ timezone, localDate, categoryKeys, goals,
    orphanTransactions: transactions.filter(t => !Object.hasOwn(categoryKeys, t.categoryId)) });
  return { fingerprint, timezone, localDate, periodStart, periodEnd, categoryKeys, categoryNames };
}

export function validateAllowancePlan(v: unknown): asserts v is DailyAllowancePlan {
  if (!record(v) || !date(v.localDate) || !text(v.timezone) || !date(v.periodStart) || !date(v.periodEnd) ||
      v.localDate < v.periodStart || v.localDate > v.periodEnd || !integer(v.daysIncludingToday) ||
      v.daysIncludingToday !== Math.round((Date.parse(v.periodEnd) - Date.parse(v.localDate)) / 86400000) + 1 ||
      !Array.isArray(v.targets)) throw new Error('The daily allowance plan is invalid.');
  const ids = new Set<string>();
  for (const target of v.targets) {
    if (!record(target) || !text(target.categoryId) || ids.has(target.categoryId) ||
        !optionalMoney(target.budgetAtStartOfDay) || !money(target.spentBeforeToday) ||
        !optionalMoney(target.openingRemainingBudget) || !optionalMoney(target.dailyAllowance) ||
        (target.budgetAtStartOfDay !== null && Number(target.budgetAtStartOfDay) < 0) ||
        (target.dailyAllowance !== null && Number(target.dailyAllowance) < 0) ||
        !['ready', 'budget_exhausted', 'missing_budget', 'zero_budget', 'fixed_expense', 'incomplete_history', 'missing_target'].includes(String(target.status))) {
      throw new Error('The daily allowance plan is invalid.');
    }
    if (['ready', 'budget_exhausted'].includes(String(target.status)) &&
        (target.budgetAtStartOfDay === null || Number(target.budgetAtStartOfDay) <= 0 ||
         target.openingRemainingBudget === null || target.dailyAllowance === null)) throw new Error('The daily allowance plan is invalid.');
    ids.add(target.categoryId);
  }
}

export function validateRecommendationResponse(value: unknown, context: SuggestionContext): RecommendationResponse {
  const invalid = () => new Error('The recommendation service returned an invalid or outdated result.');
  if (!record(value) || !timestamp(value.asOf) || value.timezone !== context.timezone ||
      localDateAt(new Date(value.asOf), context.timezone) !== context.localDate || !Array.isArray(value.recommendations)) throw invalid();
  validateAllowancePlan(value.dailyAllowancePlan);
  const plan = value.dailyAllowancePlan;
  if (plan.localDate !== context.localDate || plan.timezone !== context.timezone || plan.periodStart !== context.periodStart || plan.periodEnd !== context.periodEnd) throw invalid();
  const ids = new Set<string>();
  for (const r of value.recommendations) {
    if (!record(r) || !text(r.id) || ids.has(r.id) || !text(r.categoryId) || !Object.hasOwn(context.categoryNames, r.categoryId) ||
        r.categoryName !== context.categoryNames[r.categoryId] || !['monthly', 'daily'].includes(String(r.scope)) ||
        !['low', 'medium', 'high'].includes(String(r.priority)) || r.periodStart !== context.periodStart || r.periodEnd !== context.periodEnd ||
        !['title', 'summary', 'explanation', 'practicalSuggestion'].every(k => text(r[k])) ||
        !Array.isArray(r.evidence) || !r.evidence.length || !r.evidence.every(text) ||
        !integer(r.daysRemaining) || r.daysRemaining !== plan.daysIncludingToday - 1 ||
        !(r.source === 'llm' ? r.fallbackReason === null : r.source === 'fallback' && reasons.includes(String(r.fallbackReason))) ||
        !record(r.verifiedCandidate)) throw invalid();
    const candidate = r.verifiedCandidate;
    if (candidate.id !== r.id || candidate.categoryId !== r.categoryId || candidate.categoryName !== r.categoryName ||
        candidate.recommendationType !== r.recommendationType || candidate.priority !== r.priority ||
        candidate.periodStart !== r.periodStart || candidate.periodEnd !== r.periodEnd || !text(candidate.message) ||
        JSON.stringify(candidate.evidence) !== JSON.stringify(r.evidence)) throw invalid();
    const fields = r.scope === 'monthly' ? ['spent', 'budget', 'remainingBudget'] :
      ['spentToday', 'dailyAllowance', 'remainingDailyAllowance', 'monthlyBudget', 'monthlyRemainingBudget', 'budgetUsedForAllowance', 'openingRemainingBudget'];
    if (!fields.every(k => money(candidate[k])) || !(r.scope === 'monthly'
      ? ['approaching_budget', 'budget_reached', 'budget_exceeded'].includes(String(r.recommendationType))
      : ['daily_allowance_approaching', 'daily_allowance_exceeded'].includes(String(r.recommendationType)) &&
        candidate.localDate === context.localDate && candidate.timezone === context.timezone && candidate.daysIncludingToday === plan.daysIncludingToday)) throw invalid();
    ids.add(r.id);
  }
  return value as unknown as RecommendationResponse;
}

export async function requestRecommendations(snapshot: FinancialSnapshot, context: SuggestionContext,
  dailyAllowancePlan: DailyAllowancePlan | undefined, endpoint: string | undefined): Promise<RecommendationResponse> {
  const configuredTimeout = process.env.EXPO_PUBLIC_RECOMMENDATIONS_TIMEOUT_MS;
  const batchCount = Math.max(1, Math.ceil(snapshot.categories.length * 2 / 20));
  const timeoutMs = configuredTimeout ? Number(configuredTimeout) : Math.min(600000, Math.max(180000, batchCount * 125000 + 15000));
  const response = await requestJson(endpoint, undefined, { snapshot: recommendationSnapshot(snapshot), timezone: context.timezone,
    ...(dailyAllowancePlan ? { dailyAllowancePlan } : {}), historyComplete: true },
    { timeoutMs, allowDevelopmentHttp: true,
      validationErrorMessage: 'The recommendation request contains invalid financial data or daily targets. Check your entries and reopen Suggestions.' });
  const validated = validateRecommendationResponse(response, context);
  if (dailyAllowancePlan && JSON.stringify(validated.dailyAllowancePlan) !== JSON.stringify(dailyAllowancePlan)) {
    throw new Error('The service changed the saved daily allowance plan. Your previous plan has been retained.');
  }
  return validated;
}

export function displayRecommendation(advice: GeneratedAdvice, createdAt: string, context?: SuggestionContext): Recommendation {
  return { id: advice.id, title: advice.title, summary: advice.summary, why: advice.explanation,
    evidence: [...advice.evidence], changes: [], status: 'open', createdAt, periodType: advice.scope,
    categoryId: advice.categoryId, practicalSuggestion: advice.practicalSuggestion,
    priority: advice.priority === 'high' ? 3 : advice.priority === 'medium' ? 2 : 1,
    ...(context ? { notificationKind: 'recommendation' as const, resolved: false, generated: {
      categoryFingerprint: context.categoryKeys[advice.categoryId], localDate: context.localDate,
      timezone: context.timezone, periodStart: context.periodStart, periodEnd: context.periodEnd,
      recommendationType: advice.recommendationType, verifiedCandidate: advice.verifiedCandidate,
      source: advice.source, fallbackReason: advice.fallbackReason,
    } } : {}) };
}

export function generatedRecommendationIsCurrent(r: Recommendation, context: SuggestionContext): boolean {
  if (!r.generated) return true;
  return r.generated.timezone === context.timezone && r.generated.localDate === context.localDate &&
    r.generated.periodStart === context.periodStart && r.generated.periodEnd === context.periodEnd &&
    !!r.categoryId && Object.hasOwn(context.categoryKeys, r.categoryId) &&
    r.generated.categoryFingerprint === context.categoryKeys[r.categoryId];
}
