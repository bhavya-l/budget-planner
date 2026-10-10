import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RecommendationCard } from '@/components/RecommendationCard';
import { Body, Card, Muted, Screen, SectionHeader, Title } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useBudget } from '@/lib/store';

/**
 * Insights — all recommendations, open ones first.
 *
 * Each card deliberately shows only a headline. The reasoning lives one tap
 * away so users who want a quick check are not buried in explanations.
 */
export default function InsightsScreen() {
  const insets = useSafeAreaInsets();
  const { state } = useBudget();
  const open = state.recommendations.filter((r) => r.status === 'open');
  const past = state.recommendations.filter((r) => r.status !== 'open');

  return (
    <Screen style={{ paddingTop: insets.top + Spacing.md }}>
      <Title>Insights</Title>
      <Muted>Suggestions based on your own habits and goals. Nothing changes until you say so.</Muted>

      <SectionHeader title={`Open (${open.length})`} />
      {open.length === 0 ? (
        <Card>
          <Body>Nothing new right now. We only suggest something when there is a clear reason.</Body>
        </Card>
      ) : (
        open.map((r) => <RecommendationCard key={r.id} recommendation={r} />)
      )}

      {past.length > 0 ? (
        <>
          <SectionHeader title="Earlier" />
          {past.map((r) => (
            <RecommendationCard key={r.id} recommendation={r} compact />
          ))}
        </>
      ) : null}
    </Screen>
  );
}
