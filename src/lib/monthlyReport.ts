import { requestJson } from './api';
import type { Category, Transaction } from './types';

export interface ReportProposal {
  action: 'add' | 'split' | 'merge';
  sourceCategoryIds: string[];
  proposedCategories: { name: string; description: string }[];
  reason: string;
  transactionIds: string[];
}
export interface MonthlyReport {
  month: string; generatedAt: string; model: string; categoryRevision: number;
  currentCategoryCount: number; proposedCategoryCount: number;
  proposals: ReportProposal[];
  snapshot: {
    includedCount: number; totalSpentCents: number;
    categories: { categoryId: string; name: string; spentCents: number; budgetCents: number; purchaseCount: number }[];
    purchases: { id: string; description: string; amountCents: number; categoryId: string; date: string }[];
  };
}
export interface CachedMonthlyReport { key: string; report: MonthlyReport }

export function reportInput(transactions: Transaction[], categories: Category[], revision?: number) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 1);
  const month = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`;
  const selected = transactions.filter(t => new Date(t.date) >= start && new Date(t.date) < end)
    .slice().sort((a, b) => a.id.localeCompare(b.id));
  const body = { month, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, categoryRevision: revision, transactions: selected };
  const configured = process.env.EXPO_PUBLIC_CATEGORIES_URL;
  let endpoint: string | undefined;
  try { endpoint = configured ? new URL('/api/category-review/report', configured).toString() : undefined; } catch { /* Transport will show the configuration error. */ }
  return { body, endpoint, key: JSON.stringify({ endpoint, body, categories }), hasData: selected.some(t => t.confirmed) };
}

const requests = new Map<string, Promise<MonthlyReport>>();
export function resetMonthlyReportRequests(): void {
  requests.clear();
}
export function loadMonthlyReport(input: ReturnType<typeof reportInput>): Promise<MonthlyReport> {
  const existing = requests.get(input.key);
  if (existing) return existing;
  const pending = requestJson(input.endpoint, undefined, input.body,
    { timeoutMs: 260000, readErrorDetail: true, allowDevelopmentHttp: true }).then(value => {
      // Data crosses an HTTP boundary: fail visibly rather than render partial output.
      const r = value as MonthlyReport;
      if (!r || r.month !== input.body.month || r.categoryRevision !== input.body.categoryRevision ||
          !Number.isInteger(r.currentCategoryCount) || !Number.isInteger(r.proposedCategoryCount) ||
          !r.snapshot || !Number.isInteger(r.snapshot.totalSpentCents) || !Number.isInteger(r.snapshot.includedCount) ||
          !Array.isArray(r.snapshot.categories) || !r.snapshot.categories.every(c => c && typeof c.name === 'string' && typeof c.categoryId === 'string' && Number.isInteger(c.spentCents) && Number.isInteger(c.budgetCents)) ||
          !Array.isArray(r.snapshot.purchases) || !r.snapshot.purchases.every(p => p && typeof p.id === 'string' && typeof p.description === 'string' && Number.isInteger(p.amountCents)) ||
          !Array.isArray(r.proposals) || !r.proposals.every(p => p && ['add','split','merge'].includes(p.action) && typeof p.reason === 'string' &&
            Array.isArray(p.sourceCategoryIds) && p.sourceCategoryIds.every(id => typeof id === 'string') &&
            Array.isArray(p.transactionIds) && p.transactionIds.every(id => typeof id === 'string') &&
            Array.isArray(p.proposedCategories) && p.proposedCategories.every(c => c && typeof c.name === 'string' && typeof c.description === 'string'))) {
        throw new Error('The review service returned an incomplete report. Please retry.');
      }
      return r;
    }).finally(() => requests.delete(input.key));
  requests.set(input.key, pending);
  return pending;
}

/** Spending is deterministic and can be displayed without a model or API response. */
export function summarizeReportSpending(input: ReturnType<typeof reportInput>, categories: Category[]): MonthlyReport['snapshot'] {
  const purchases = input.body.transactions.filter(t => t.confirmed).map(t => ({
    id: t.id, description: t.description, amountCents: Math.round(t.amount * 100), categoryId: t.categoryId, date: t.date,
  }));
  const rows = categories.map(c => ({ categoryId: c.id, name: c.name, budgetCents: Math.round(c.budget * 100),
    spentCents: 0, purchaseCount: 0 }));
  for (const p of purchases) {
    let row = rows.find(c => c.categoryId === p.categoryId);
    if (!row) { row = { categoryId: p.categoryId, name: 'Unavailable category', budgetCents: 0, spentCents: 0, purchaseCount: 0 }; rows.push(row); }
    row.spentCents += p.amountCents; row.purchaseCount += 1;
  }
  return { includedCount: purchases.length, totalSpentCents: purchases.reduce((total, p) => total + p.amountCents, 0), categories: rows, purchases };
}
