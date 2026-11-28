import pool from '../../demo/purchases.json';
import monthlyReview from '../../demo/monthly-review-purchases.json';
import type { Category, Settings, Transaction } from './types';

export const DEMO_TRANSACTION_PREFIX = 'generated-demo:';

/** Fixed October fixture, independent of the user's actual income and current goal. */
export const DEMO_OCTOBER_SAVINGS_PLAN: NonNullable<Settings['monthlySavingsPlan']> = {
  month: '2026-10', incomeCents: 300_000, target: 450,
  mode: 'percent', value: 15, allocationMethod: 'income-share', overrides: {},
};

/** Random everyday spending plus guaranteed review evidence; no classifier calls. */
export function buildDemoPurchases(categories: Category[], now = new Date()): Transaction[] {
  const available = new Set(categories.map(category => category.id));
  if (!available.has('other')) {
    throw new Error('Demo purchases need the Other category for the monthly review. Complete category setup and try again.');
  }
  // One rent payment, a few bills, and a mix of everyday spending per full month.
  const quotas: Record<string, number> = {
    rent: 1, utilities: 3, groceries: 8, dining: 12, transport: 4, fun: 2,
  };
  const eligible = pool.purchases.filter(purchase =>
    purchase.clarity === 'clear' && purchase.expectedCategoryIds.length === 1 &&
    available.has(purchase.expectedCategoryIds[0]) &&
    // These two fixture descriptions contain month names that may not match the demo.
    !/\b(november|december)\b/i.test(purchase.description),
  );
  if (!eligible.length) {
    throw new Error('No sample purchases match the available categories. Refresh categories and try again.');
  }

  const transactions: Transaction[] = [];
  for (const offset of [-1, 0]) {
    const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    const lastDay = offset === 0 ? now.getDate() : daysInMonth;
    const month = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`;
    // Keep every themed purchase in the completed month reviewed by the report.
    if (offset === -1) {
      monthlyReview.purchases.forEach((purchase, index) => {
        const day = 1 + Math.floor(index * (lastDay - 1) / (monthlyReview.purchases.length - 1));
        const date = new Date(start.getFullYear(), start.getMonth(), day, 12);
        transactions.push({
          id: `${DEMO_TRANSACTION_PREFIX}${month}:${purchase.id}`,
          description: purchase.description,
          amount: purchase.amountCents / 100,
          categoryId: 'other',
          date: new Date(Math.min(date.getTime(), now.getTime())).toISOString(),
          confidence: 1,
          confirmed: true,
        });
      });
    }
    for (const [categoryId, fullMonthCount] of Object.entries(quotas)) {
      const candidates = eligible.filter(purchase => purchase.expectedCategoryIds[0] === categoryId);
      // Fisher–Yates: sample without replacement within each category/month.
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      const count = categoryId === 'rent' || categoryId === 'utilities'
        ? fullMonthCount
        : Math.max(1, Math.round(fullMonthCount * lastDay / daysInMonth));
      candidates.slice(0, count).forEach((purchase, index) => {
        // Spread daily spending through the month, with at least one entry today.
        const day = categoryId === 'rent' ? 1 : index === 0 && categoryId === 'dining'
          ? lastDay : 1 + Math.floor(Math.random() * lastDay);
        const date = new Date(start.getFullYear(), start.getMonth(), day, 12 + Math.floor(Math.random() * 8));
        transactions.push({
          id: `${DEMO_TRANSACTION_PREFIX}${month}:${purchase.id}`,
          description: purchase.description,
          amount: purchase.amountCents / 100,
          categoryId,
          date: new Date(Math.min(date.getTime(), now.getTime())).toISOString(),
          confidence: 1,
          confirmed: true,
        });
      });
    }
  }
  return transactions.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
