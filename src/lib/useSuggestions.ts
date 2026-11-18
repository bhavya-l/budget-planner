import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { displayRecommendation, suggestionContext } from './recommendations';
import type { FinancialSnapshot } from './recommendations';
import { ensureSuggestions, readSuggestionCache, RECOMMENDATION_WORDING_VERSION } from './suggestionCache';
import { useBudget } from './store';

export function useSuggestions(snapshot: FinancialSnapshot, { generate = true }: { generate?: boolean } = {}) {
  const endpoint = process.env.EXPO_PUBLIC_RECOMMENDATIONS_URL;
  const { dispatch } = useBudget();
  const currentSnapshot = useRef(snapshot);
  currentSnapshot.current = snapshot;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const context = suggestionContext(snapshot, timezone);
    const current = () => active && suggestionContext(currentSnapshot.current, timezone).fingerprint === context.fingerprint;
    setLoading(true);
    setError('');
    void (async () => {
      try {
        const cache = await readSuggestionCache();
        if (!current()) return;
        const cached = cache.generation;
        if (cached?.wordingVersion === RECOMMENDATION_WORDING_VERSION && cached.context.fingerprint === context.fingerprint) {
          dispatch({ type: 'SET_RECOMMENDATIONS', fingerprint: context.fingerprint, asOf: cached.response.asOf,
            recommendations: cached.response.recommendations.map(r => displayRecommendation(r, cached.response.asOf, context)) });
        }
        if (!generate) return;
        const generation = await ensureSuggestions(snapshot, context, endpoint);
        if (!current() || !generation) return;
        dispatch({ type: 'SET_RECOMMENDATIONS', fingerprint: context.fingerprint, asOf: generation.response.asOf,
          recommendations: generation.response.recommendations.map(r => displayRecommendation(r, generation.response.asOf, context)) });
      } catch (failure) {
        if (!current()) return;
        setError(failure instanceof Error ? failure.message : 'Suggestions could not be retrieved.');
        // An unsuccessful refresh never clears valid cached advice.
      } finally {
        if (active) setLoading(false);
      }
    })();
    // Keep the provider call alive for a subsequent focus/remount to join it.
    // This prevents double generation in Strict Mode and quick back navigation.
    return () => { active = false; };
  }, [snapshot, endpoint, generate, dispatch]));

  return { loading, error };
}
