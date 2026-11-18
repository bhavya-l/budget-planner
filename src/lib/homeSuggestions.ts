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
