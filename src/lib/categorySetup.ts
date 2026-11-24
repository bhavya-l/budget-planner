import type { Category } from './types';

export type CategoryDraft = Omit<Category, 'budget'> & { amount: string };
type Starter = { id: string; name: string; emoji: string; fixed?: boolean };
const starters: Record<string, Starter> = {
  rent: { id: 'rent', name: 'Housing', emoji: '🏠', fixed: true },
  utilities: { id: 'utilities', name: 'Bills', emoji: '💡', fixed: true },
  groceries: { id: 'groceries', name: 'Groceries', emoji: '🛒' },
  dining: { id: 'dining', name: 'Eating Out', emoji: '🍔' },
  transport: { id: 'transport', name: 'Transport', emoji: '🚗' },
  education: { id: 'education', name: 'Education', emoji: '📚' },
  health: { id: 'health', name: 'Health', emoji: '💚' },
  fun: { id: 'fun', name: 'Leisure', emoji: '🎉' },
  shopping: { id: 'shopping', name: 'Shopping', emoji: '🛍️' },
  childcare: { id: 'childcare', name: 'Childcare', emoji: '🧸', fixed: true },
  school: { id: 'school', name: 'Kids & School', emoji: '🎒' },
  other: { id: 'other', name: 'Other', emoji: '📦' },
};

export const categoryTemplates = [
  { id: 'student', name: 'Student', description: 'Room for education, everyday essentials, and fun.',
    categories: ['rent', 'utilities', 'groceries', 'dining', 'transport', 'education', 'health', 'fun', 'other'] },
  { id: 'working', name: 'Working Adult', description: 'Everyday living, work travel, and time for yourself.',
    categories: ['rent', 'utilities', 'groceries', 'dining', 'transport', 'health', 'shopping', 'fun', 'other'] },
  { id: 'parent', name: 'Parent', description: 'Family essentials, childcare, and activities together.',
    categories: ['rent', 'utilities', 'groceries', 'dining', 'transport', 'health', 'childcare', 'school', 'fun', 'other'] },
  { id: 'custom', name: 'Start from scratch', description: 'Build your own list, with Other as a fallback.', categories: ['other'] },
] as const;

export function templateDraft(id: string): CategoryDraft[] {
  const template = categoryTemplates.find(t => t.id === id);
  if (!template) throw new Error('Choose a category template.');
  return template.categories.map(key => {
    const c = starters[key];
    return { id: c.id, name: key === 'fun' ? id === 'parent' ? 'Family Activities' : id === 'student' ? 'Fun' : c.name : c.name,
      emoji: c.emoji, elasticity: c.fixed ? 'fixed' : 'elastic', recurring: !!c.fixed, amount: '' };
  });
}

export function categoryDraft(categories: Category[]): CategoryDraft[] {
  return categories.map(({ budget, ...c }) => ({ ...c, amount: budget.toFixed(2) }));
}

/** Blank is unfinished; an explicit zero is a valid allocation. Calculate in cents. */
export function moneyCents(value: string): number | null {
  const text = value.trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const cents = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= 100_000_000_000_000 ? cents : null;
}

export function draftProblem(draft: CategoryDraft[]): string | null {
  if (!draft.length) return 'Pick a starting point or build your own list.';
  if (draft.length > 255) return 'Use at most 255 categories.';
  const names = draft.map(c => c.name.trim().replace(/\s+/g, ' ').toLowerCase());
  if (names.some(n => !n || n.length > 100)) return 'Give each category a name of 1–100 characters.';
  if (new Set(names).size !== names.length) return 'Give each category a different name.';
  if (!draft.some(c => c.id === 'other')) return 'Keep Other for purchases that do not fit elsewhere.';
  if (draft.some(c => moneyCents(c.amount) === null)) return 'Enter a monthly budget for every category. Use 0 for no allocation.';
  if (!Number.isSafeInteger(draft.reduce((sum, c) => sum + moneyCents(c.amount)!, 0))) return 'The total budget is too large.';
  return null;
}

export function finishCategories(draft: CategoryDraft[]): Category[] {
  const problem = draftProblem(draft);
  if (problem) throw new Error(problem);
  return draft.map(({ amount, ...c }) => ({ ...c, name: c.name.trim().replace(/\s+/g, ' '), budget: moneyCents(amount)! / 100 }));
}
