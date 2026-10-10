import type {
  AppNotification,
  Category,
  Goal,
  Recommendation,
  Settings,
  Transaction,
} from './types';

/**
 * Seed data so the skeleton has something to render. In the real app this
 * comes from the backend (see Work Plan: Bhavya / Justin).
 */

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

export const seedCategories: Category[] = [
  {
    id: 'rent',
    name: 'Rent',
    emoji: '🏠',
    budget: 850,
    elasticity: 'fixed',
    recurring: true,
    keywords: ['rent', 'lease', 'apartment'],
  },
  {
    id: 'utilities',
    name: 'Utilities',
    emoji: '💡',
    budget: 120,
    elasticity: 'fixed',
    recurring: true,
    keywords: ['electric', 'water', 'internet', 'wifi', 'phone', 'bill'],
  },
  {
    id: 'groceries',
    name: 'Groceries',
    emoji: '🛒',
    budget: 300,
    elasticity: 'elastic',
    recurring: false,
    keywords: ['heb', 'h-e-b', 'kroger', 'walmart', 'grocery', 'groceries', 'aldi', 'trader'],
  },
  {
    id: 'dining',
    name: 'Eating Out',
    emoji: '🍔',
    budget: 180,
    elasticity: 'elastic',
    recurring: false,
    keywords: [
      'coffee',
      'starbucks',
      'lunch',
      'dinner',
      'chipotle',
      'pizza',
      'tacos',
      'restaurant',
      'cafe',
      'boba',
      'doordash',
      'uber eats',
    ],
  },
  {
    id: 'transport',
    name: 'Transport',
    emoji: '🚗',
    budget: 100,
    elasticity: 'elastic',
    recurring: false,
    keywords: ['gas', 'fuel', 'uber', 'lyft', 'bus', 'parking', 'shell', 'exxon'],
  },
  {
    id: 'fun',
    name: 'Fun & Social',
    emoji: '🎉',
    budget: 120,
    elasticity: 'elastic',
    recurring: false,
    keywords: ['movie', 'concert', 'game', 'bar', 'drinks', 'tickets', 'bowling', 'spotify', 'netflix'],
  },
  {
    id: 'other',
    name: 'Other',
    emoji: '📦',
    budget: 80,
    elasticity: 'elastic',
    recurring: false,
    keywords: [],
  },
];

export const seedTransactions: Transaction[] = [
  { id: 't1', description: 'Rent', amount: 850, categoryId: 'rent', date: daysAgo(9), confidence: 0.98, confirmed: true },
  { id: 't2', description: 'Internet bill', amount: 60, categoryId: 'utilities', date: daysAgo(8), confidence: 0.95, confirmed: true },
  { id: 't3', description: 'HEB groceries', amount: 84.2, categoryId: 'groceries', date: daysAgo(7), confidence: 0.93, confirmed: true },
  { id: 't4', description: 'Starbucks coffee', amount: 5.4, categoryId: 'dining', date: daysAgo(6), confidence: 0.91, confirmed: true },
  { id: 't5', description: 'Chipotle lunch', amount: 12.75, categoryId: 'dining', date: daysAgo(5), confidence: 0.9, confirmed: true },
  { id: 't6', description: 'Gas', amount: 42, categoryId: 'transport', date: daysAgo(5), confidence: 0.88, confirmed: true },
  { id: 't7', description: 'Movie tickets', amount: 28, categoryId: 'fun', date: daysAgo(4), confidence: 0.86, confirmed: true },
  { id: 't8', description: 'Boba with friends', amount: 7.5, categoryId: 'dining', date: daysAgo(3), confidence: 0.84, confirmed: true },
  { id: 't9', description: 'Kroger', amount: 61.3, categoryId: 'groceries', date: daysAgo(2), confidence: 0.9, confirmed: true },
  { id: 't10', description: 'Dinner downtown', amount: 38, categoryId: 'dining', date: daysAgo(1), confidence: 0.82, confirmed: true },
  { id: 't11', description: 'Doordash', amount: 24.6, categoryId: 'dining', date: daysAgo(0), confidence: 0.9, confirmed: true },
  { id: 't12', description: 'Amazon order', amount: 19.99, categoryId: 'other', date: daysAgo(0), confidence: 0.45, confirmed: false },
];

export const seedRecommendations: Recommendation[] = [
  {
    id: 'r1',
    title: 'Shift $30 from Eating Out to your Emergency Fund',
    summary: 'You are on track to pass your Eating Out plan this month. A small shift keeps your goal on pace.',
    why:
      'Over the last 3 months, Eating Out has averaged 20% above plan while Groceries has stayed under. ' +
      'Eating Out is a flexible category, so trimming it does not affect any recurring bills.',
    evidence: [
      'Eating Out: $116 spent so far, $180 planned (64%) with 2 weeks left',
      'Groceries: $146 spent so far, $300 planned (49%)',
      'Emergency Fund is $45 behind pace for a 6-month target',
    ],
    changes: [
      { categoryId: 'dining', delta: -30 },
    ],
    status: 'open',
    createdAt: daysAgo(1),
  },
  {
    id: 'r2',
    title: 'Lower your Transport plan to $80',
    summary: 'You have spent well under your Transport plan for 3 months in a row.',
    why:
      'Transport has not exceeded $75 in any of the last 3 months. Lowering the plan frees $20 for other categories ' +
      'without changing how you actually spend.',
    evidence: ['Jul: $68', 'Aug: $71', 'Sep: $74'],
    changes: [
      { categoryId: 'transport', delta: -20 },
      { categoryId: 'groceries', delta: 20 },
    ],
    status: 'open',
    createdAt: daysAgo(3),
  },
];

export const seedNotifications: AppNotification[] = [
  {
    id: 'n1',
    type: 'limit',
    title: 'Eating Out is at 64% with 2 weeks to go',
    body: 'At your current pace you would finish the month around $210 — about $30 over plan. No action needed yet, just a heads up.',
    date: daysAgo(0),
    read: false,
    categoryId: 'dining',
  },
  {
    id: 'n2',
    type: 'recommendation',
    title: 'New suggestion: shift $30 toward your Emergency Fund',
    body: 'Tap to see why we suggested this and try it out before applying.',
    date: daysAgo(1),
    read: false,
    recommendationId: 'r1',
  },
  {
    id: 'n3',
    type: 'habit',
    title: 'Your Transport spending has settled lower',
    body: 'Three months in a row under $75. We can adjust the plan if you want.',
    date: daysAgo(3),
    read: true,
    recommendationId: 'r2',
  },
];

export const seedGoals: Goal[] = [
  {
    id: 'g1',
    name: 'Emergency Fund',
    target: 1500,
    saved: 420,
    monthlyContribution: 150,
  },
];

export const defaultSettings: Settings = {
  onboarded: false,
  monthlyIncome: 1900,
  confidenceThreshold: 0.75,
  notifications: {
    approachingLimit: true,
    habitChanges: true,
    recommendations: true,
    weeklySummary: false,
  },
};
