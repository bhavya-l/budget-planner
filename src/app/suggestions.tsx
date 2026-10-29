import { useRouter } from 'expo-router';

import { NotificationList } from '@/components/NotificationList';
import { RecommendationCard } from '@/components/RecommendationCard';
import { Body, Button, Card, Muted, Screen, SectionHeader } from '@/components/ui';
import { useBudget } from '@/lib/store';

/**
 * Daily suggestions detail — every recommendation plus active alerts.
 *
 * Each card deliberately shows only a headline. The reasoning lives one tap
 * away so users who want a quick check are not buried in explanations.
 */
export default function SuggestionsScreen() {
  const router = useRouter();
  const { state } = useBudget();
  const open = state.recommendations.filter((r) => r.status === 'open');
  const past = state.recommendations.filter((r) => r.status !== 'open');

  return (
    <Screen>
      <Muted>Based on your own habits and goals. Nothing changes until you say so.</Muted>

      <SectionHeader title={`Suggestions (${open.length})`} />
      {open.length === 0 ? (
        <Card>
          <Body>Nothing new right now. We only suggest something when there is a clear reason.</Body>
        </Card>
      ) : (
        open.map((r) => <RecommendationCard key={r.id} recommendation={r} />)
      )}

      {state.notifications.length > 0 ? (
        <>
          <SectionHeader title={`Alerts (${state.notifications.length})`} action="Preferences" onAction={() => router.push('/alerts')} />
          <NotificationList showNextSteps />
        </>
      ) : null}

      {past.length > 0 ? (
        <>
          <SectionHeader title="Earlier" />
          {past.map((r) => (
            <RecommendationCard key={r.id} recommendation={r} compact />
          ))}
        </>
      ) : null}

      <Button label="Try a different plan in What-if" variant="secondary" onPress={() => router.push('/what-if')} />
    </Screen>
  );
}
