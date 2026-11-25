import { useCallback, useEffect, useRef, useState } from 'react';
import { requestWhatIfPlans, type WhatIfPlansResponse } from './whatIfPlans';
import type { WhatIfRecommendationInput } from './whatIfRecommendationInput';

/** Explicit requests only. Invalidation/unmount aborts and rejects even late successful responses. */
export function useWhatIfPlans() {
  const [result, setResult] = useState<WhatIfPlansResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const cancel = useCallback(() => { sequence.current += 1; controller.current?.abort(); controller.current = null; }, []);
  const invalidate = useCallback(() => {
    cancel(); setResult(null); setLoading(false); setError('');
  }, [cancel]);
  const pause = useCallback(() => { cancel(); setLoading(false); }, [cancel]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancel(); };
  }, [cancel]);
  const generate = useCallback(async (prepare: () => WhatIfRecommendationInput) => {
    invalidate();
    const id = sequence.current;
    const active = () => mounted.current && sequence.current === id;
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    try {
      const input = prepare();
      const response = await requestWhatIfPlans(input, request.signal);
      if (active()) setResult(response);
    } catch (failure) {
      if (active()) setError(failure instanceof Error ? failure.message : 'Plans could not be retrieved.');
    } finally {
      if (active()) { setLoading(false); controller.current = null; }
    }
  }, [invalidate]);
  return { result, loading, error, generate, invalidate, pause };
}
