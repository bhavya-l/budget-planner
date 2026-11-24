import { requestJson } from './api';
import type { Category } from './types';

export interface CategorySnapshot { revision: number; categories: Category[]; archivedCategories?: Category[]; appliedMonth?: string | null }

function validateSnapshot(value: unknown): CategorySnapshot {
  if (typeof value !== 'object' || value === null || !('revision' in value) ||
      !Number.isSafeInteger(value.revision) || Number(value.revision) < 1 || !('categories' in value)) {
    throw new Error('The category service returned an invalid revision.');
  }
  const validCategories = (items: unknown): items is Category[] => Array.isArray(items) && items.every(category =>
    typeof category === 'object' && category !== null &&
    typeof category.id === 'string' && category.id.trim().length > 0 &&
    typeof category.name === 'string' && category.name.trim().length > 0 &&
    typeof category.emoji === 'string' &&
    typeof category.budget === 'number' && Number.isFinite(category.budget) && category.budget >= 0 &&
    (category.elasticity === 'fixed' || category.elasticity === 'elastic') &&
    typeof category.recurring === 'boolean') && new Set(items.map(category => category.id)).size === items.length;
  const result = value.categories;
  const archived: unknown = 'archivedCategories' in value ? value.archivedCategories : [];
  const appliedMonth: unknown = 'appliedMonth' in value ? value.appliedMonth : null;
  if (!validCategories(result) || !result.length || !validCategories(archived) ||
      archived.some(category => result.some(active => active.id === category.id)) ||
      !(appliedMonth === null || typeof appliedMonth === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(appliedMonth))) {
    throw new Error('The category service returned invalid categories.');
  }
  return { revision: Number(value.revision), categories: result, archivedCategories: archived, appliedMonth };
}

export async function getCategories(endpoint: string | undefined, signal?: AbortSignal): Promise<CategorySnapshot> {
  return validateSnapshot(await requestJson(endpoint, signal, undefined, { allowDevelopmentHttp: true }));
}

export async function saveCategories(endpoint: string | undefined, snapshot: CategorySnapshot): Promise<CategorySnapshot> {
  return validateSnapshot(await requestJson(endpoint, undefined, snapshot, { method: 'PUT', allowDevelopmentHttp: true }));
}

export async function resetCategories(endpoint: string | undefined): Promise<CategorySnapshot> {
  if (!endpoint) throw new Error('Category service is not configured.');
  return validateSnapshot(await requestJson(new URL('/api/categories/reset', endpoint).toString(),
    undefined, {}, { allowDevelopmentHttp: true, readErrorDetail: true }));
}

export async function applyCategoryReview(snapshot: CategorySnapshot, effectiveMonth: string): Promise<CategorySnapshot> {
  const base = process.env.EXPO_PUBLIC_CATEGORIES_URL;
  if (!base) throw new Error('Category service is not configured.');
  return validateSnapshot(await requestJson(new URL('/api/categories/apply-review', base).toString(), undefined,
    { revision: snapshot.revision, categories: snapshot.categories, effectiveMonth,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }, { readErrorDetail: true, allowDevelopmentHttp: true }));
}
