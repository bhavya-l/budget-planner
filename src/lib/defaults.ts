import type { Settings } from './types';

/** Preferences for a fresh installation; no sample financial records. */
export const defaultSettings: Settings = {
  onboarded: false,
  monthlyIncome: 0,
  confidenceThreshold: 0.75,
  notifications: {
    dailyGoals: true,
    monthlyBudget: true,
    approachingLimit: true,
    approachingLimitThreshold: 0.8,
    habitChanges: true,
    recommendations: true,
    weeklySummary: false,
  },
};
