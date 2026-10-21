import { requestJson } from './api';

const MAX_PURCHASE_TEXT_LENGTH = 2000;

export interface ClassificationResult {
  /** null means the purchase needs clarification. */
  categoryId: string | null;
  confidence: number;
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
  return { categoryId: result.categoryId, confidence: result.confidence };
}
