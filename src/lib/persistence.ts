import AsyncStorage from '@react-native-async-storage/async-storage';
import { deserializeBudget, serializeBudget } from './budgetSerialization';
import type { AppState } from './store';

// Retain this key for migration. The payload now carries schemaVersion: 2.
// Device/browser-local until authenticated storage exists.
const STORAGE_KEY = 'budget-planner:local-demo:v1';
let pendingWrite: Promise<void> = Promise.resolve();

export async function loadBudget(): Promise<AppState | null> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  return raw ? deserializeBudget(raw) : null;
}

export function saveBudget(state: AppState): Promise<void> {
  const snapshot = serializeBudget(state);
  pendingWrite = pendingWrite.catch(() => {}).then(() => AsyncStorage.setItem(STORAGE_KEY, snapshot));
  return pendingWrite;
}
