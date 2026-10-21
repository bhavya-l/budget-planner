import { requestJson } from './api';
import type { Category } from './types';

/** Retrieve categories separately, for display and other category-based features. */
export async function getCategories(endpoint: string | undefined, signal?: AbortSignal): Promise<Category[]> {
  const result = await requestJson(endpoint, signal);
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
  return result;
}
