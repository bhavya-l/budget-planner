import { requestJson } from './api';
import type { Category } from './types';

export interface CategorySnapshot { revision: number; categories: Category[] }

function validateSnapshot(value: unknown): CategorySnapshot {
  if (typeof value !== 'object' || value === null || !('revision' in value) ||
      !Number.isSafeInteger(value.revision) || Number(value.revision) < 1 || !('categories' in value)) {
    throw new Error('The category service returned an invalid revision.');
  }
  const result = value.categories;
  if (!Array.isArray(result) || !result.every((category): category is Category =>
    typeof category === 'object' && category !== null &&
    typeof category.id === 'string' && category.id.trim().length > 0 &&
    typeof category.name === 'string' && category.name.trim().length > 0 &&
    typeof category.emoji === 'string' &&
    typeof category.budget === 'number' && Number.isFinite(category.budget) && category.budget >= 0 &&
    (category.elasticity === 'fixed' || category.elasticity === 'elastic') &&
    typeof category.recurring === 'boolean') ||
    new Set(result.map((category) => category.id)).size !== result.length) {
    throw new Error('The category service returned invalid categories.');
  }
  return { revision: Number(value.revision), categories: result };
}

export async function getCategories(endpoint: string | undefined, signal?: AbortSignal): Promise<CategorySnapshot> {
  return validateSnapshot(await requestJson(endpoint, signal, undefined, { allowDevelopmentHttp: true }));
}

export async function saveCategories(endpoint: string | undefined, snapshot: CategorySnapshot): Promise<CategorySnapshot> {
  return validateSnapshot(await requestJson(endpoint, undefined, snapshot, { method: 'PUT', allowDevelopmentHttp: true }));
}
