import type { Recommendation } from './types';

/** Only stored budget proposals should prefill What-if or mark a proposal accepted. */
export function recommendationWhatIfRoute(recommendation: Pick<Recommendation, 'id' | 'changes'>) {
  return recommendation.changes.length
    ? { pathname: '/what-if' as const, params: { fromRecommendation: recommendation.id } }
    : '/what-if' as const;
}
