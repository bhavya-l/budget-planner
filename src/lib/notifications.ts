import type { AppNotification, Category, NotificationPrefs, Recommendation, Transaction } from './types';
import { formatMoney } from './format';

export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function isCurrentMonth(date: string, now: Date): boolean {
  // Date-only values represent local calendar days, not UTC midnight.
  const parsed = new Date(date.length === 10 ? `${date}T00:00:00` : date);
  return Number.isFinite(parsed.getTime()) && monthKey(parsed) === monthKey(now) && parsed <= now;
}

export function monthlySpending(transactions: Transaction[], now: Date): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const t of transactions) {
    if (isCurrentMonth(t.date, now) && Number.isFinite(t.amount)) {
      totals[t.categoryId] = (totals[t.categoryId] ?? 0) + Math.round(t.amount * 100);
    }
  }
  return Object.fromEntries(Object.entries(totals).map(([id, cents]) => [id, cents / 100]));
}

export const visibleNotifications = (items: AppNotification[]) => items
  .filter((n) => !n.dismissed && !n.resolved)
  .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || b.date.localeCompare(a.date));

/** Reconcile conditions while retaining read/dismissed tombstones for stable IDs. */
export function reconcileNotifications(
  previous: AppNotification[], categories: Category[], transactions: Transaction[],
  recommendations: Recommendation[], prefs: NotificationPrefs, now: Date,
): AppNotification[] {
  const candidates: AppNotification[] = [];
  const spent = monthlySpending(transactions, now);
  const threshold = Number.isFinite(prefs.approachingLimitThreshold)
    ? Math.min(1, Math.max(0.1, prefs.approachingLimitThreshold)) : 0.8;
  const thresholdPercent = Math.round(threshold * 100);
  if (prefs.monthlyBudget !== false && prefs.approachingLimit) {
    for (const c of categories) {
      const amount = spent[c.id] ?? 0;
      if (!(c.budget > 0 && amount > 0 && Math.round(amount * 100) * 100 >= Math.round(c.budget * 100) * thresholdPercent)) continue;
      candidates.push({
        id: `limit:${monthKey(now)}:${c.id}`, type: 'limit', periodType: 'monthly', categoryId: c.id,
        title: `${c.name}: ${Math.round(amount / c.budget * 100)}% of monthly budget`,
        body: `You have spent ${formatMoney(amount)} of your ${formatMoney(c.budget)} ${c.name} budget this month. Review expenses and your remaining plan.`,
        date: now.toISOString(), read: false, priority: amount >= c.budget ? 3 : 2,
      });
    }
  }
  // Integration point: a service must supply evidence-backed recommendations with
  // notificationKind, periodType, stable IDs, and status. Never infer history from demo copy.
  for (const r of recommendations) {
    const kind = r.notificationKind;
    if (!kind || r.status !== 'open' || r.resolved || !r.evidence.length || !r.why.trim()) continue;
    // Existing recommendations predate daily goals and describe the monthly plan.
    const periodType = r.periodType ?? 'monthly';
    if (periodType === 'daily' ? prefs.dailyGoals === false : prefs.monthlyBudget === false) continue;
    if (!(kind === 'habit' ? prefs.habitChanges : prefs.recommendations)) continue;
    candidates.push({ id: `${kind}:${r.id}`, type: kind, periodType, title: r.title,
      body: r.summary, recommendationId: r.id, categoryId: r.categoryId, date: r.createdAt, read: false, priority: r.priority ?? 1 });
  }
  const byId = new Map(candidates.map((n) => [n.id, n]));
  const result = previous.map((old) => {
    const next = byId.get(old.id);
    byId.delete(old.id);
    return next ? { ...next, read: old.read, dismissed: old.dismissed, date: old.date, resolved: false }
      : { ...old, periodType: old.periodType ?? 'monthly', resolved: true };
  });
  return [...result, ...byId.values()];
}
