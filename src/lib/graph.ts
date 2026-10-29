import type { Transaction } from './types';

/**
 * Helpers for the overall-budget graph.
 *
 * A "period" is a time window (today, this week, this month). Within it we
 * compare two lines:
 *   - actual:   cumulative spending so far, from the window start to "now"
 *   - proposed: a straight line from $0 at the window start to the window's
 *               budget at the window end — i.e. the pace that lands exactly
 *               on plan.
 * All x values are normalised to 0..1 across the window so the SVG component
 * can draw any period the same way.
 */

export type Period = 'day' | 'week' | 'month';

export const PERIODS: { id: Period; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
];

export interface PeriodWindow {
  period: Period;
  start: Date;
  end: Date;
  /** Human label, e.g. "Today", "This week", "October 2026". */
  label: string;
  /** Same label for use mid-sentence, e.g. "today", "this week", "October 2026". */
  labelInSentence: string;
  /** Fraction of the monthly budget that belongs to this window. */
  budgetFraction: number;
  /** Short labels for the x-axis start / end. */
  axisStart: string;
  axisEnd: string;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function daysInMonth(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

function ordinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

export function periodWindow(period: Period, now = new Date()): PeriodWindow {
  const dim = daysInMonth(now);
  if (period === 'day') {
    const start = startOfDay(now);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return {
      period,
      start,
      end,
      label: 'Today',
      labelInSentence: 'today',
      budgetFraction: 1 / dim,
      axisStart: '12am',
      axisEnd: '12am',
    };
  }
  if (period === 'week') {
    // Weeks start on Monday.
    const start = startOfDay(now);
    const dow = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - dow);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return {
      period,
      start,
      end,
      label: 'This week',
      labelInSentence: 'this week',
      budgetFraction: 7 / dim,
      axisStart: 'Mon',
      axisEnd: 'Sun',
    };
  }
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const monthLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  return {
    period,
    start,
    end,
    label: monthLabel,
    labelInSentence: monthLabel,
    budgetFraction: 1,
    axisStart: ordinal(1),
    axisEnd: ordinal(dim),
  };
}

function parseDate(iso: string): Date {
  // Date-only values are local calendar days.
  return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
}

export function inWindow(t: Transaction, w: PeriodWindow): boolean {
  const d = parseDate(t.date);
  return d >= w.start && d < w.end;
}

/** 0..1 position of a date within the window, clamped. */
export function xOf(date: Date, w: PeriodWindow): number {
  const span = w.end.getTime() - w.start.getTime();
  return Math.max(0, Math.min(1, (date.getTime() - w.start.getTime()) / span));
}

export interface GraphPoint {
  x: number;
  y: number;
}

export interface GraphSeries {
  /** Cumulative actual spending from window start to now. */
  actual: GraphPoint[];
  /** Straight projection of the actual pace to the end of the window. */
  projected: GraphPoint[];
  /** Straight line from 0 to the window budget. */
  proposed: GraphPoint[];
  /** Where "now" sits on the x axis (0..1). */
  nowX: number;
  spent: number;
  budget: number;
  /** What the proposed line says you should have spent by now. */
  proposedNow: number;
  /** spent / nowX — where the actual pace lands at the end of the window. */
  projectedEnd: number;
  /** Max y across everything, padded, for scaling. */
  yMax: number;
}

export function buildSeries(
  transactions: Transaction[],
  monthlyBudget: number,
  w: PeriodWindow,
  now = new Date(),
): GraphSeries {
  const budget = monthlyBudget * w.budgetFraction;
  const nowX = xOf(now, w);

  const inside = transactions
    .filter((t) => inWindow(t, w) && parseDate(t.date) <= now && Number.isFinite(t.amount))
    .sort((a, b) => parseDate(a.date).getTime() - parseDate(b.date).getTime());

  const actual: GraphPoint[] = [{ x: 0, y: 0 }];
  let running = 0;
  for (const t of inside) {
    const x = xOf(parseDate(t.date), w);
    // Step: hold the previous value until this moment, then jump.
    actual.push({ x, y: running });
    running = Math.round((running + t.amount) * 100) / 100;
    actual.push({ x, y: running });
  }
  actual.push({ x: nowX, y: running });

  const spent = running;
  const projectedEnd = nowX > 0.02 ? spent / nowX : spent;
  const projected: GraphPoint[] = [
    { x: nowX, y: spent },
    { x: 1, y: projectedEnd },
  ];
  const proposed: GraphPoint[] = [
    { x: 0, y: 0 },
    { x: 1, y: budget },
  ];
  const proposedNow = budget * nowX;
  const yMax = Math.max(budget, projectedEnd, spent, 1) * 1.1;

  return { actual, projected, proposed, nowX, spent, budget, proposedNow, projectedEnd, yMax };
}

/** Spending per category inside the window. */
export function spentByCategoryInWindow(
  transactions: Transaction[],
  w: PeriodWindow,
  now = new Date(),
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const t of transactions) {
    if (!inWindow(t, w) || parseDate(t.date) > now || !Number.isFinite(t.amount)) continue;
    totals[t.categoryId] = Math.round(((totals[t.categoryId] ?? 0) + t.amount) * 100) / 100;
  }
  return totals;
}

/** Transactions dated today, newest first. */
export function todaysTransactions(transactions: Transaction[], now = new Date()): Transaction[] {
  const w = periodWindow('day', now);
  return transactions
    .filter((t) => inWindow(t, w))
    .sort((a, b) => parseDate(b.date).getTime() - parseDate(a.date).getTime());
}

/** Group transactions by local calendar day, newest day first. */
export function groupByDay(transactions: Transaction[]): { dayKey: string; date: Date; items: Transaction[]; total: number }[] {
  const groups = new Map<string, { date: Date; items: Transaction[]; total: number }>();
  for (const t of transactions) {
    const d = startOfDay(parseDate(t.date));
    const key = d.toISOString();
    const g = groups.get(key) ?? { date: d, items: [], total: 0 };
    g.items.push(t);
    g.total = Math.round((g.total + t.amount) * 100) / 100;
    groups.set(key, g);
  }
  return [...groups.entries()]
    .map(([dayKey, g]) => ({
      dayKey,
      ...g,
      items: g.items.sort((a, b) => parseDate(b.date).getTime() - parseDate(a.date).getTime()),
    }))
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}
