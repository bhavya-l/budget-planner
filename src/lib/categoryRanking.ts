import type { Category, Transaction } from './types';

/**
 * On-device category matcher for the Add an entry screen.
 *
 * Ranks every budget category against the entry's name and amount so the
 * screen can update suggestions on each keystroke without a network call.
 * Evidence, strongest first:
 *  - the user's own confirmed entries with a similar name (this is how the
 *    matcher learns their merchants and corrections),
 *  - a small keyword list for the starter categories, plus the words in each
 *    category's name (so user-created categories match too),
 *  - how close the amount is to what the category usually costs,
 *  - how often the category is used at all (tie-breaker).
 *
 * When the classification backend is configured its answer is laid over this
 * ranking with `applyClassifierRanking`.
 */

export interface RankedCategory {
  category: Category;
  /** 0..1 share of the evidence. Across the whole list these sum to 1. */
  match: number;
  /** Plain-language reason, present only when there is specific evidence. */
  reason?: string;
}

export interface CategoryRanking {
  /** Every category, best match first. */
  ranked: RankedCategory[];
  /** False when nothing in the name matched and the order is amount/habit only. */
  hasNameMatch: boolean;
}

/** Keywords for the starter categories, keyed by category id. */
const KEYWORDS: Record<string, string[]> = {
  rent: ['rent', 'lease', 'landlord', 'apartment', 'housing', 'mortgage'],
  utilities: [
    'utility', 'bill', 'electric', 'electricity', 'power', 'energy', 'water', 'internet', 'wifi',
    'phone', 'gas bill', 'trash', 'att', 'verizon', 'tmobile', 'spectrum', 'xfinity',
  ],
  groceries: [
    'grocery', 'groceries', 'supermarket', 'market', 'produce', 'heb', 'kroger', 'walmart', 'aldi',
    'costco', 'safeway', 'target', 'whole foods', 'trader joes',
  ],
  dining: [
    'restaurant', 'breakfast', 'brunch', 'lunch', 'dinner', 'coffee', 'cafe', 'boba', 'pizza',
    'burger', 'taco', 'sushi', 'takeout', 'starbucks', 'chipotle', 'mcdonalds', 'whataburger',
    'doordash', 'ubereats', 'uber eats', 'grubhub',
  ],
  transport: [
    'gas', 'fuel', 'uber', 'lyft', 'taxi', 'bus', 'train', 'metro', 'parking', 'toll', 'car',
    'oil change', 'shell', 'exxon', 'chevron',
  ],
  fun: [
    'movie', 'ticket', 'concert', 'festival', 'game', 'bowling', 'party', 'bar', 'drink', 'club',
    'museum', 'netflix', 'spotify', 'steam',
  ],
  other: ['amazon', 'gift', 'misc'],
};

const STOPWORDS = new Set(['a', 'an', 'and', 'at', 'for', 'from', 'in', 'my', 'of', 'on', 'out', 'the', 'to', 'with']);

/**
 * How much each kind of evidence counts. Tuned so that, with the default 75%
 * threshold, repeating a past entry or two agreeing hints is a confident
 * match, while a single keyword or the amount alone is not.
 */
const WEIGHT = {
  /** One matching keyword or category-name word; phrases get +1 per extra word. */
  term: 3,
  /** A keyword the user is still typing ("starb" for "starbucks"), as a fraction of `term`. */
  partialTerm: 0.6,
  /** An identical past entry; similar entries scale down from this. */
  history: 6,
  /** Amount equal to the category's usual amount. */
  amount: 0.5,
  /** Shared across categories by how often each is used. */
  habit: 0.3,
  /** Shared equally across categories so one weak hint never reads as near-certain. */
  doubt: 1.75,
};

const PARTIAL_MIN_LENGTH = 3;

/** Lowercased words with ASCII punctuation removed; other scripts pass through. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[\u0000-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u007f]+/g, ' ')
    .split(' ')
    .filter(Boolean);
}

/** Drops a plural "s" so "movies" matches "movie" and "tacos" matches "taco". */
function stem(word: string): string {
  return word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
}

function tokenize(text: string): string[] {
  return [...new Set(words(text).filter((w) => !STOPWORDS.has(w)).map(stem))];
}

interface Term {
  /** As written, for the "Matches …" reason. */
  label: string;
  stems: string[];
}

function toTerm(label: string): Term {
  return { label, stems: words(label).map(stem) };
}

const KEYWORD_TERMS: Record<string, Term[]> = Object.fromEntries(
  Object.entries(KEYWORDS).map(([id, list]) => [id, list.map(toTerm)]),
);

function termsFor(category: Category): Term[] {
  const nameTerms = words(category.name).filter((w) => !STOPWORDS.has(w)).map(toTerm);
  const seen = new Set<string>();
  return [...(KEYWORD_TERMS[category.id] ?? []), ...nameTerms].filter((term) => {
    const key = term.stems.join(' ');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function rankCategories(
  name: string,
  amount: number | null,
  categories: Category[],
  transactions: Transaction[],
): CategoryRanking {
  const tokens = tokenize(name);
  const tokenSet = new Set(tokens);
  // The word still being typed may match the start of a keyword.
  const typing = words(name).at(-1) ?? '';
  const partial = typing.length >= PARTIAL_MIN_LENGTH ? [typing, stem(typing)] : [];

  // Only confirmed entries teach the matcher; unreviewed guesses do not.
  const history = transactions
    .filter((t) => t.confirmed)
    .map((t) => ({ categoryId: t.categoryId, description: t.description, amount: t.amount, tokens: tokenize(t.description) }));

  const scored = categories.map((category) => {
    let termScore = 0;
    let termLabel: string | undefined;
    let strongestTerm = 0;
    for (const term of termsFor(category)) {
      let strength = 0;
      if (term.stems.every((s) => tokenSet.has(s))) strength = 1;
      else if (term.stems.length === 1 && partial.some((p) => term.stems[0].startsWith(p))) strength = WEIGHT.partialTerm;
      if (strength === 0) continue;
      const points = strength * (WEIGHT.term + term.stems.length - 1);
      termScore += points;
      // Explain with the most specific match ("gas bill" over "bill").
      if (points > strongestTerm) {
        strongestTerm = points;
        termLabel = term.label;
      }
    }

    const past = history.filter((h) => h.categoryId === category.id);
    let similarity = 0;
    let similarTo: string | undefined;
    if (tokens.length > 0) {
      for (const entry of past) {
        const shared = entry.tokens.filter((t) => tokenSet.has(t)).length;
        if (shared === 0) continue;
        const jaccard = shared / (tokens.length + entry.tokens.length - shared);
        if (jaccard > similarity) {
          similarity = jaccard;
          similarTo = entry.description;
        }
      }
    }

    const usual = median(past.map((h) => h.amount)) ?? (category.recurring && category.budget > 0 ? category.budget : undefined);
    const closeness = amount && amount > 0 && usual ? Math.min(amount, usual) / Math.max(amount, usual) : 0;
    const habit = history.length > 0 ? past.length / history.length : 0;

    const nameScore = termScore + WEIGHT.history * similarity;
    const score =
      nameScore + WEIGHT.amount * closeness * closeness + WEIGHT.habit * habit + WEIGHT.doubt / categories.length;

    let reason: string | undefined;
    if (similarTo && similarity >= 0.5) reason = `Like your entry “${similarTo}”`;
    else if (termLabel) reason = `Matches “${termLabel}”`;
    else if (similarTo) reason = `Similar to “${similarTo}”`;
    else if (closeness >= 0.8) reason = 'Close to what you usually spend here';

    return { category, score, nameScore, reason };
  });

  const total = scored.reduce((sum, s) => sum + s.score, 0);
  const ranked = scored
    .map((s, index) => ({ ...s, index }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ category, score, reason }) => ({ category, match: total > 0 ? score / total : 0, reason }));

  return { ranked, hasNameMatch: scored.some((s) => s.nameScore > 0) };
}

/**
 * Lays the backend classifier's answer over the on-device ranking.
 *
 * Categories the classifier scored take its confidence. Anything it did not
 * score (an older backend that returns only its top pick, or a category that
 * exists only in the app) shares the remaining probability in on-device
 * proportion. The result is re-sorted so the list is always best match first.
 */
export function applyClassifierRanking(
  local: RankedCategory[],
  classifier: { categoryId: string; confidence: number }[],
): RankedCategory[] {
  const confidenceById = new Map<string, number>();
  for (const entry of classifier) {
    if (!confidenceById.has(entry.categoryId) && local.some((r) => r.category.id === entry.categoryId)) {
      confidenceById.set(entry.categoryId, entry.confidence);
    }
  }
  if (confidenceById.size === 0) return local;

  const scoredMass = Math.min(1, [...confidenceById.values()].reduce((a, b) => a + b, 0));
  const unscoredMass = local.filter((r) => !confidenceById.has(r.category.id)).reduce((sum, r) => sum + r.match, 0);

  return local
    .map((r, index) => {
      const confidence = confidenceById.get(r.category.id);
      const match = confidence ?? (unscoredMass > 0 ? ((1 - scoredMass) * r.match) / unscoredMass : 0);
      return { ...r, match, index, scored: confidence !== undefined };
    })
    .sort((a, b) => b.match - a.match || Number(b.scored) - Number(a.scored) || a.index - b.index)
    .map(({ category, match, reason }) => ({ category, match, reason }));
}
