// Run with node --test tests/notifications.cjs. No added test dependencies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const cache = new Map();
const disk = new Map();
const storage = {
  getItem: async key => disk.get(key) ?? null,
  setItem: async (key, value) => { disk.set(key, value); },
};
let context;
let route;
let closed;
const jsx = (type, props) => ({ type, props });
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} };
  cache.set(file, module);
  const localRequire = name => {
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (name === 'react') return { createContext: () => ({}), useContext: () => context };
    if (name === 'react-native') return { Pressable: 'Pressable', View: 'View', Text: 'Text' };
    if (name === '@react-native-async-storage/async-storage') return storage;
    if (name === 'expo-router') return { useRouter: () => ({ push: r => { route = r; } }) };
    if (name.startsWith('@expo/')) return () => null;
    if (name === './ui') return { Card: 'Card', Body: 'Body', Muted: 'Muted' };
    let target = name.startsWith('@/') ? path.resolve('src', name.slice(2)) : path.resolve(path.dirname(file), name);
    if (!path.extname(target)) target += fs.existsSync(target + '.ts') ? '.ts' : '.tsx';
    return load(target);
  };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports;
}
const { reducer, initialState } = load('src/lib/store.tsx');
const { visibleNotifications: visible, monthlySpending } = load('src/lib/notifications.ts');
const now = new Date('2026-10-26T12:00:00');
const category = { id: 'dining', name: 'Dining', budget: 300, elasticity: 'elastic', recurring: false, emoji: '' };
const tx = (amount, id = 't1', date = '2026-10-20') => ({ id, date, amount, categoryId: 'dining', confirmed: true, confidence: 1, description: 'Lunch' });
function base(amount = 239.99) {
  return { ...initialState, categories: [category], transactions: [tx(amount)], recommendations: [], notifications: [] };
}
const step = (s, a) => reducer(s, a, now);
test('threshold crossing produces one contextual alert; repeat updates and refresh preserve identity', () => {
  let s = step(base(), { type: 'RECONCILE' });
  assert.equal(visible(s.notifications).length, 0);
  s = step(s, { type: 'UPSERT_TRANSACTION', transaction: tx(240) });
  assert.equal(visible(s.notifications).length, 1);
  assert.match(s.notifications[0].body, /\$240 of your \$300 Dining budget/);
  const id = s.notifications[0].id;
  for (let i = 0; i < 5; i++) s = step(s, { type: 'RECONCILE' });
  s = step(base(), { type: 'HYDRATE', state: JSON.parse(JSON.stringify(s)) });
  assert.equal(s.notifications.length, 1);
  assert.equal(s.notifications[0].id, id);
  const custom = step(base(255), { type: 'UPDATE_NOTIFICATION_PREFS', patch: { approachingLimitThreshold: 0.8500000000000001 } });
  assert.equal(visible(custom.notifications).length, 1);
});
test('read, dismissed and custom preferences survive serialization and recrossing', () => {
  let s = step(base(240), { type: 'RECONCILE' });
  const id = s.notifications[0].id;
  s = step(s, { type: 'MARK_NOTIFICATION_READ', notificationId: id });
  s = step(s, { type: 'DISMISS_NOTIFICATION', notificationId: id });
  s = step(s, { type: 'UPDATE_NOTIFICATION_PREFS', patch: { approachingLimitThreshold: 0.9, recommendations: false } });
  s = step(base(), { type: 'HYDRATE', state: JSON.parse(JSON.stringify(s)) });
  s = step(s, { type: 'UPSERT_TRANSACTION', transaction: tx(290) });
  assert.equal(visible(s.notifications).length, 0);
  assert.equal(s.notifications[0].read, true);
  assert.equal(s.settings.notifications.approachingLimitThreshold, 0.9);
  assert.equal(s.settings.notifications.recommendations, false);
});
test('storage adapter saves final state in order and reloads read/dismissed states and preferences', async () => {
  const { saveBudget, loadBudget } = load('src/lib/persistence.ts');
  disk.clear();
  assert.equal(await loadBudget(), null);
  let s = step(base(240), { type: 'RECONCILE' });
  const first = saveBudget(s);
  s = step(s, { type: 'MARK_NOTIFICATION_READ', notificationId: s.notifications[0].id });
  s = step(s, { type: 'DISMISS_NOTIFICATION', notificationId: s.notifications[0].id });
  s = step(s, { type: 'UPDATE_NOTIFICATION_PREFS', patch: { approachingLimitThreshold: 0.95 } });
  const last = saveBudget(s);
  await Promise.all([first, last]);
  const restored = await loadBudget();
  assert.equal(restored.notifications[0].read, true);
  assert.equal(restored.notifications[0].dismissed, true);
  assert.equal(restored.settings.notifications.approachingLimitThreshold, 0.95);
  assert.equal(visible(step(restored, { type: 'RECONCILE' }).notifications).length, 0);
  disk.set('budget-planner:local-demo:v1', '{broken');
  await assert.rejects(loadBudget());
  disk.clear();
});
test('disabled types stay quiet; transaction correction, deletion, budget and month changes resolve conditions', () => {
  const s = step(base(240), { type: 'RECONCILE' });
  for (const action of [
    { type: 'UPDATE_NOTIFICATION_PREFS', patch: { approachingLimit: false } },
    { type: 'UPSERT_TRANSACTION', transaction: tx(100) },
    { type: 'DELETE_TRANSACTION', transactionId: 't1' },
    { type: 'SET_TRANSACTION_CATEGORY', transactionId: 't1', categoryId: 'groceries' },
    { type: 'SET_CATEGORY_BUDGET', categoryId: 'dining', budget: 500 },
  ]) assert.equal(visible(step(s, action).notifications).length, 0);
  assert.equal(visible(reducer(s, { type: 'RECONCILE' }, new Date('2026-11-01T12:00:00')).notifications).length, 0);
  let disabled = step(base(), { type: 'UPDATE_NOTIFICATION_PREFS', patch: { approachingLimit: false } });
  disabled = step(disabled, { type: 'UPSERT_TRANSACTION', transaction: tx(300) });
  assert.equal(disabled.notifications.length, 0);
});
test('monthly totals exclude old/future data and handle refunds and zero budgets', () => {
  assert.equal(monthlySpending([tx(240), tx(-10, 'refund'), tx(500, 'old', '2026-09-30'), tx(500, 'future', '2026-10-30')], now).dining, 230);
  assert.equal(visible(step({ ...base(240), categories: [{ ...category, budget: 0 }] }, { type: 'RECONCILE' }).notifications).length, 0);
});
test('demo history generates no recommendation claims; verified integration respects preferences and status', () => {
  let s = step({ ...base(0), recommendations: initialState.recommendations }, { type: 'RECONCILE' });
  assert.equal(s.notifications.length, 0);
  const r = { ...initialState.recommendations[0], notificationKind: 'habit' };
  s = step(s, { type: 'SET_RECOMMENDATIONS', recommendations: [r] });
  assert.equal(visible(s.notifications).length, 1);
  assert.equal(visible(step(s, { type: 'UPDATE_NOTIFICATION_PREFS', patch: { habitChanges: false } }).notifications).length, 0);
  assert.equal(visible(step(s, { type: 'SET_RECOMMENDATION_STATUS', recommendationId: r.id, status: 'accepted' }).notifications).length, 0);
});
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)];
}
test('rendered alert actions mark read, route to category/recommendation, close panel and dismiss without changing budgets', () => {
  const { NotificationList } = load('src/components/NotificationList.tsx');
  for (const target of ['category', 'recommendation']) {
    let s = step(base(240), { type: 'RECONCILE' });
    if (target === 'recommendation') s.notifications = [{ ...s.notifications[0], categoryId: undefined, recommendationId: 'r1' }];
    const originalBudgets = JSON.stringify(s.categories);
    context = { state: s, dispatch: a => { s = step(s, a); } };
    closed = false;
    const tree = NotificationList({ onOpen: () => { closed = true; } });
    nodes(tree).find(n => n.props?.accessibilityLabel?.startsWith('Open ')).props.onPress();
    assert.equal(s.notifications[0].read, true);
    assert.equal(closed, true);
    assert.equal(route.pathname, `/${target}/[id]`);
    assert.equal(route.params.id, target === 'category' ? 'dining' : 'r1');
    nodes(tree).find(n => n.props?.accessibilityLabel?.startsWith('Dismiss ')).props.onPress();
    assert.equal(visible(s.notifications).length, 0);
    assert.equal(JSON.stringify(s.categories), originalBudgets);
  }
});

test('Home shares active alerts, hides dismissed/resolved alerts, and groups related verified recommendations', () => {
  const { homeNotifications, relatedRecommendation } = load('src/lib/homeSuggestions.ts');
  let s = step(base(240), { type: 'RECONCILE' });
  const r = { ...initialState.recommendations[0], notificationKind: 'recommendation' };
  s = step(s, { type: 'SET_RECOMMENDATIONS', recommendations: [r] });
  assert.equal(visible(s.notifications).length, 2);
  assert.equal(homeNotifications(s.notifications, s.recommendations).length, 1);
  assert.equal(relatedRecommendation(s.notifications[0], s.notifications, s.recommendations).id, r.id);
  const disabled = step(s, { type: 'UPDATE_NOTIFICATION_PREFS', patch: { recommendations: false } });
  assert.equal(relatedRecommendation(disabled.notifications[0], disabled.notifications, disabled.recommendations), undefined);
  const dismissed = step(s, { type: 'DISMISS_NOTIFICATION', notificationId: s.notifications[0].id });
  assert.equal(homeNotifications(dismissed.notifications, dismissed.recommendations)[0].recommendationId, r.id);
  const resolved = step(s, { type: 'SET_CATEGORY_BUDGET', categoryId: 'dining', budget: 500 });
  assert.equal(homeNotifications(resolved.notifications, resolved.recommendations).some(n => n.type === 'limit'), false);
  assert.equal(homeNotifications([], initialState.recommendations).length, 0);
});

test('Home next steps focus What-if and open related explanations, marking shared alerts read without applying changes', () => {
  const { NotificationList } = load('src/components/NotificationList.tsx');
  let s = step(base(240), { type: 'RECONCILE' });
  const before = JSON.stringify(s.categories);
  context = { state: { ...s, notifications: visible(s.notifications) }, dispatch: a => { s = step(s, a); } };
  let tree = NotificationList({ notifications: visible(s.notifications), showNextSteps: true });
  nodes(tree).find(n => n.props?.accessibilityLabel?.startsWith('Explore budget')).props.onPress();
  assert.deepEqual(route, { pathname: '/what-if', params: { focus: 'dining' } });
  assert.equal(s.notifications[0].read, true);
  const r = { ...initialState.recommendations[0], notificationKind: 'recommendation' };
  s = step(s, { type: 'SET_RECOMMENDATIONS', recommendations: [r] });
  context = { state: { ...s, notifications: visible(s.notifications) }, dispatch: a => { s = step(s, a); } };
  tree = NotificationList({ notifications: [s.notifications[0]], showNextSteps: true });
  nodes(tree).find(n => n.props?.accessibilityLabel?.startsWith('Review suggestion for')).props.onPress();
  assert.deepEqual(route, { pathname: '/recommendation/[id]', params: { id: r.id } });
  assert.equal(s.notifications.every(n => n.read), true);
  assert.equal(JSON.stringify(s.categories), before);
  context.state.categories = [{ ...category, elasticity: 'fixed' }];
  tree = NotificationList({ notifications: [s.notifications[0]], showNextSteps: true });
  assert.equal(nodes(tree).some(n => n.props?.accessibilityLabel?.startsWith('Explore budget')), false);
});
