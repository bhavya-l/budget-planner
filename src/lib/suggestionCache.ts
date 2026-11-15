/** Request/allowance cache. Recommendation statuses live in the shared store. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { record, requestRecommendations, validateAllowancePlan, validateRecommendationResponse } from './recommendations';
import type { DailyAllowancePlan, FinancialSnapshot, RecommendationResponse, SuggestionContext } from './recommendations';

const STORAGE_KEY = 'budget-planner:local-demo:suggestions:v1';
// Refresh older copy once, while retaining daily targets and shared status tombstones.
export const RECOMMENDATION_WORDING_VERSION = 1;
interface Generation { endpoint: string; context: SuggestionContext; response: RecommendationResponse; wordingVersion?: number }
interface Cache { version: 1; generation?: Generation; dailyAllowancePlan?: DailyAllowancePlan }
let memory: Cache | undefined;
let loading: Promise<Cache> | undefined;
let queue: Promise<unknown> = Promise.resolve();
let latestKey = '';
let epoch = 0;
let dirty = false;
let writes: Promise<void> = Promise.resolve();
const pending = new Map<string, Promise<Generation | undefined>>();
const failures = new Map<string, { at: number; error: Error }>();

export async function readSuggestionCache(): Promise<Cache> {
  if (memory) return memory;
  const readEpoch = epoch;
  if (!loading) loading = (async () => {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (readEpoch !== epoch) throw new Error('Suggestions were reset.');
    if (!raw) return (memory = { version: 1 });
    const saved: unknown = JSON.parse(raw);
    if (!record(saved) || saved.version !== 1) throw new Error('Saved suggestions could not be loaded.');
    if (saved.dailyAllowancePlan !== undefined) validateAllowancePlan(saved.dailyAllowancePlan);
    if (saved.generation !== undefined) {
      const g = saved.generation;
      if (!record(g) || typeof g.endpoint !== 'string' || !record(g.context)) {
        throw new Error('Saved suggestions could not be loaded.');
      }
      const context = g.context;
      if (!['fingerprint', 'timezone', 'localDate', 'periodStart', 'periodEnd'].every(k => typeof context[k] === 'string') ||
          !record(context.categoryKeys) || !Object.values(context.categoryKeys).every(v => typeof v === 'string') ||
          !record(context.categoryNames) || !Object.values(context.categoryNames).every(v => typeof v === 'string')) {
        throw new Error('Saved suggestions could not be loaded.');
      }
      validateRecommendationResponse(g.response, context as unknown as SuggestionContext);
    }
    return (memory = saved as unknown as Cache);
  })().catch(() => {
    if (readEpoch === epoch) loading = undefined;
    throw new Error('Saved suggestions or daily targets could not be loaded. Generation was paused to protect your existing daily targets.');
  });
  return loading;
}

async function persistCache(): Promise<void> {
  const value = memory;
  const payload = JSON.stringify(value);
  writes = writes.catch(() => {}).then(() => AsyncStorage.setItem(STORAGE_KEY, payload));
  await writes;
  if (memory === value) dirty = false;
}

export async function resetSuggestionCache(): Promise<void> {
  epoch += 1;
  latestKey = '';
  memory = undefined;
  loading = undefined;
  dirty = false;
  pending.clear();
  failures.clear();
  queue = Promise.resolve();
  // Finish only storage writes, not a potentially long provider request. Old
  // requests check the epoch before writing and cannot restore reset data.
  writes = writes.catch(() => {}).then(() => AsyncStorage.removeItem(STORAGE_KEY));
  await writes;
}

/** Join identical calls across rerenders/remounts. Serialize changed snapshots so
 * the first returned daily plan can be reused by the next request. */
export function ensureSuggestions(snapshot: FinancialSnapshot, context: SuggestionContext,
  endpoint: string | undefined): Promise<Generation | undefined> {
  const key = JSON.stringify([endpoint?.trim() ?? '', context.fingerprint]);
  const requestEpoch = epoch;
  latestKey = key;
  const existing = pending.get(key);
  if (existing) return existing;
  const task = queue.then(async () => {
    const cache = await readSuggestionCache();
    if (requestEpoch !== epoch || latestKey !== key) return undefined;
    if (dirty) {
      try { await persistCache(); }
      catch { throw new Error('Suggestions and daily targets could not be saved. Check device storage and reopen this screen.'); }
    }
    if (requestEpoch !== epoch || latestKey !== key) return undefined;
    if (cache.generation?.wordingVersion === RECOMMENDATION_WORDING_VERSION && cache.generation.context.fingerprint === context.fingerprint && cache.generation.endpoint === (endpoint?.trim() ?? '')) return cache.generation;
    const failed = failures.get(key);
    if (failed && Date.now() - failed.at < 60000) throw failed.error;
    const saved = cache.dailyAllowancePlan;
    const plan = saved?.localDate === context.localDate && saved.timezone === context.timezone &&
      saved.periodStart === context.periodStart && saved.periodEnd === context.periodEnd ? saved : undefined;
    try {
      const response = await requestRecommendations(snapshot, context, plan, endpoint);
      if (requestEpoch !== epoch) return undefined;
      const generation = { endpoint: endpoint?.trim() ?? '', context, response, wordingVersion: RECOMMENDATION_WORDING_VERSION };
      // A superseded response may establish the first daily plan, but must never
      // replace the advice selected for a newer financial snapshot.
      memory = { ...cache, dailyAllowancePlan: response.dailyAllowancePlan,
        ...(latestKey === key ? { generation } : {}) };
      dirty = true;
      try { await persistCache(); }
      catch { throw new Error('Suggestions were received, but daily targets could not be saved. Keep this session open and check device storage.'); }
      failures.delete(key);
      return latestKey === key ? generation : undefined;
    } catch (error) {
      if (requestEpoch !== epoch) return undefined;
      const failure = error instanceof Error ? error : new Error('Suggestions could not be retrieved.');
      failures.set(key, { at: Date.now(), error: failure });
      // Only a brief retry cooldown is kept; no timers or background scheduling.
      for (const [oldKey, old] of failures) if (Date.now() - old.at >= 60000) failures.delete(oldKey);
      throw failure;
    }
  });
  pending.set(key, task);
  queue = task.catch(() => {});
  const clear = () => { if (pending.get(key) === task) pending.delete(key); };
  void task.then(clear, clear);
  return task;
}
