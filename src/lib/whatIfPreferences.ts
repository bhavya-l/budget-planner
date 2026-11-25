import type { WhatIfScenarioPreference } from './whatIfRecommendationInput';

export interface PreferenceDraft { action: 'increase' | 'reduce' | 'protect'; amount: string }
export type PreferenceDrafts = Readonly<Record<string, PreferenceDraft>>;

/** Parse dollars once, without floating-point multiplication of a decimal amount. */
export function allocationCents(text: string): number {
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text.trim())) throw new Error('Enter a nonnegative dollar amount with up to two decimal places.');
  const [whole = '', fraction = ''] = text.trim().split('.');
  const cents = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error('Enter an amount within the supported safe integer cent range.');
  return cents;
}
export function increaseCents(text: string): number {
  const cents = allocationCents(text);
  if (cents <= 0) throw new Error('Enter an additional dollar amount greater than zero.');
  return cents;
}
export function scenarioPreferences(drafts: PreferenceDrafts): WhatIfScenarioPreference[] {
  return Object.keys(drafts).sort().map(categoryId => {
    const draft = drafts[categoryId];
    return draft.action === 'increase'
      ? { categoryId, action: 'increase', requestedIncreaseCents: increaseCents(draft.amount) }
      : { categoryId, action: draft.action };
  });
}
