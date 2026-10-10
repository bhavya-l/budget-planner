import type { Category } from './types';

export interface ParsedEntry {
  /** The description with the amount stripped out. */
  description: string;
  amount: number | null;
  categoryId: string;
  /** 0..1 confidence in the chosen category. */
  confidence: number;
}

/**
 * Mock "manual text extraction" (Figure 1 in the report).
 *
 * Takes a single line like "coffee at starbucks 5.40" and pulls out an amount
 * and a best-guess category with a confidence score. The real system will
 * replace this with the backend classifier; the UI only depends on the shape
 * of `ParsedEntry`.
 */
export function parseEntry(raw: string, categories: Category[]): ParsedEntry {
  const text = raw.trim();

  // Amount: first number, optional leading $, optional decimals.
  const amountMatch = text.match(/\$?\s*(\d+(?:[.,]\d{1,2})?)/);
  const amount = amountMatch ? parseFloat(amountMatch[1].replace(',', '.')) : null;
  const description = amountMatch
    ? text.replace(amountMatch[0], '').replace(/\s{2,}/g, ' ').trim()
    : text;

  const lower = description.toLowerCase();
  let best: { categoryId: string; score: number } | null = null;

  for (const category of categories) {
    let score = 0;
    for (const keyword of category.keywords) {
      if (lower.includes(keyword)) {
        // Longer keywords are more specific, weight them a bit higher.
        score += keyword.length >= 6 ? 2 : 1;
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { categoryId: category.id, score };
    }
  }

  if (!best) {
    const fallback = categories.find((c) => c.id === 'other') ?? categories[0];
    return { description, amount, categoryId: fallback.id, confidence: 0.35 };
  }

  // Map score to a confidence that saturates around 0.95.
  const confidence = Math.min(0.95, 0.6 + best.score * 0.15);
  return { description, amount, categoryId: best.categoryId, confidence };
}

export function describeConfidence(confidence: number): string {
  if (confidence >= 0.85) return 'High';
  if (confidence >= 0.65) return 'Medium';
  return 'Low';
}
