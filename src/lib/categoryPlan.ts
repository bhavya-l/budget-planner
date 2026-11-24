import type { Category } from './types';
import type { ReportProposal } from './monthlyReport';

/** Allocate integer cents deterministically, including any leftover pennies. */
export function proposedPlan(current: Category[], proposals: ReportProposal[], accepted: boolean[], prefix: string) {
  let next = current.map(c => ({ ...c }));
  const added = new Set<string>();
  const removed = new Set<string>();
  const additions = proposals.flatMap((p, i) => accepted[i] && p.action === 'add' ? p.proposedCategories.map((c, j) => ({ c, i, j })) : []);
  const divide = (cents: number, count: number, index: number) => (Math.floor(cents / count) + (index < cents % count ? 1 : 0)) / 100;
  const make = (name: string, budget: number, i: number, j: number, sources: Category[]): Category => {
    const id = `${prefix}-${i}-${j}`;
    added.add(id);
    return { id, name, budget, emoji: sources[0]?.emoji ?? '📦',
      elasticity: sources.every(c => c.elasticity === 'fixed') ? 'fixed' : 'elastic', recurring: sources.some(c => c.recurring) };
  };
  if (additions.length) {
    const other = next.find(c => c.id === 'other');
    if (!other) throw new Error('Other is missing. Refresh categories.');
    const cents = Math.round(other.budget * 100);
    other.budget = divide(cents, additions.length + 1, 0);
    additions.forEach(({ c, i, j }, index) => next.push(make(c.name, divide(cents, additions.length + 1, index + 1), i, j, [other])));
  }
  proposals.forEach((p, i) => {
    if (!accepted[i] || p.action === 'add') return;
    const sources = current.filter(c => p.sourceCategoryIds.includes(c.id));
    const cents = sources.reduce((sum, c) => sum + Math.round(c.budget * 100), 0);
    p.sourceCategoryIds.forEach(id => removed.add(id));
    next = next.filter(c => !p.sourceCategoryIds.includes(c.id));
    p.proposedCategories.forEach((c, j) => next.push(make(c.name, divide(cents, p.proposedCategories.length, j), i, j, sources)));
  });
  return { categories: next, added, removed };
}
