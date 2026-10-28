import { visibleNotifications } from './notifications';
import type { AppNotification, Recommendation } from './types';

/** Only connect suggestions backed by an active, enabled notification. */
export function relatedRecommendation(
  alert: AppNotification, notifications: AppNotification[], recommendations: Recommendation[],
): Recommendation | undefined {
  const active = visibleNotifications(notifications);
  return recommendations.find(r => r.status === 'open' && r.notificationKind && r.why.trim() && r.evidence.length &&
    active.some(n => n.recommendationId === r.id) &&
    (alert.recommendationId === r.id || (alert.type === 'limit' &&
      r.changes.some(change => change.categoryId === alert.categoryId))));
}

/** Keep Home concise and avoid showing a suggestion twice alongside its limit alert. */
export function homeNotifications(notifications: AppNotification[], recommendations: Recommendation[]): AppNotification[] {
  const active = visibleNotifications(notifications);
  const linkedIds = new Set(active.filter(n => n.type === 'limit')
    .map(n => relatedRecommendation(n, active, recommendations)?.id).filter(Boolean));
  return active.filter(n => !n.recommendationId || !linkedIds.has(n.recommendationId)).slice(0, 2);
}
