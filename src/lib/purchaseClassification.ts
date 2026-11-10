import { requestJson } from './api';

const MAX_PURCHASE_TEXT_LENGTH = 2000;

export interface CategoryConfidence {
  categoryId: string;
  confidence: number;
}

export interface ClassificationResult {
  /** null means the purchase needs clarification. */
  categoryId: string | null;
  confidence: number;
  /**
   * Every category the backend scored, best match first. Backends that only
   * report their top pick yield a one-item list (empty when categoryId is null).
   */
  ranked: CategoryConfidence[];
}

function isCategoryConfidence(value: unknown): value is CategoryConfidence {
  return typeof value === 'object' && value !== null &&
    'categoryId' in value && typeof value.categoryId === 'string' && value.categoryId.trim().length > 0 &&
    'confidence' in value && typeof value.confidence === 'number' && Number.isFinite(value.confidence) &&
    value.confidence >= 0 && value.confidence <= 1;
}

/** The backend owns category lookup and Jev question construction. */
export async function classifyPurchase(
  rawText: string,
  endpoint: string | undefined,
  signal?: AbortSignal,
): Promise<ClassificationResult> {
  const text = rawText.trim();
  if (!text) throw new Error('Enter a purchase description first.');
  if (text.length > MAX_PURCHASE_TEXT_LENGTH) {
    throw new Error(`Keep the purchase description under ${MAX_PURCHASE_TEXT_LENGTH + 1} characters.`);
  }
  const result = await requestJson(endpoint, signal, { text });
  if (typeof result !== 'object' || result === null ||
      !('categoryId' in result) || !('confidence' in result) ||
      !(result.categoryId === null || (typeof result.categoryId === 'string' && result.categoryId.trim())) ||
      typeof result.confidence !== 'number' || !Number.isFinite(result.confidence) ||
      result.confidence < 0 || result.confidence > 1) {
    throw new Error('The classification service returned an invalid result.');
  }

  let ranked: CategoryConfidence[];
  if ('ranked' in result && result.ranked !== undefined) {
    if (!Array.isArray(result.ranked) || !result.ranked.every(isCategoryConfidence)) {
      throw new Error('The classification service returned an invalid result.');
    }
    ranked = [...result.ranked].sort((a, b) => b.confidence - a.confidence);
  } else {
    ranked = result.categoryId ? [{ categoryId: result.categoryId, confidence: result.confidence }] : [];
  }
  return { categoryId: result.categoryId, confidence: result.confidence, ranked };
}
