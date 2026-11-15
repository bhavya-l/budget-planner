import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { NotificationList } from '@/components/NotificationList';
import { RecommendationCard } from '@/components/RecommendationCard';
import { Body, Button, Card, Muted, Screen, SectionHeader } from '@/components/ui';
import { useBudget } from '@/lib/store';
import { useSuggestions } from '@/lib/useSuggestions';
import { Colors, font } from '@/constants/theme';
import type { NotificationPeriodType } from '@/lib/types';

/**
 * Daily suggestions detail — every recommendation plus active alerts.
 *
 * Each card deliberately shows only a headline. The reasoning lives one tap
 * away so users who want a quick check are not buried in explanations.
 */
export default function SuggestionsScreen() {
  const router = useRouter();
  const { state } = useBudget();
  const snapshot = useMemo(() => ({ categories: state.categories, archivedCategories: state.archivedCategories, transactions: state.transactions, goals: state.goals }),
    [state.categories, state.archivedCategories, state.transactions, state.goals]);
  const generated = useSuggestions(snapshot);
  const [period, setPeriod] = useState<NotificationPeriodType>('daily');
  const open = state.recommendations.filter(r => r.status === 'open' && !r.resolved);
  const items = open.filter(r => (r.periodType ?? 'monthly') === period);
  const past = state.recommendations.filter(r => (r.status !== 'open' || r.resolved) && (r.periodType ?? 'monthly') === period);

  return (
    <Screen>
      <Muted>Ideas based on your recorded spending. You decide what to change.</Muted>

      <SectionHeader title={`Suggestions (${open.length})`} />
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 24, backgroundColor: Colors.surfaceStrong }}>
        {([{ value: 'daily', label: 'Daily Goals' }, { value: 'monthly', label: 'Monthly Insights' }] as const).map(tab => {
          const selected = period === tab.value;
          const count = open.filter(r => (r.periodType ?? 'monthly') === tab.value).length;
          return <Pressable key={tab.value} accessibilityRole="tab" accessibilityState={{ selected }}
            accessibilityLabel={`${tab.label}, ${count} suggestions`} onPress={() => setPeriod(tab.value)}
            style={{ flex: 1, minHeight: 44, padding: 10, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? Colors.background : 'transparent' }}>
            <Text style={{ color: selected ? Colors.text : Colors.textMuted, ...font(selected ? '600' : '500') }}>{tab.label}{count ? ` (${count})` : ''}</Text>
          </Pressable>;
        })}
      </View>
      {generated.loading ? <Card><ActivityIndicator accessibilityLabel="Loading personalized suggestions" /><Muted>Reviewing your daily and monthly spending. This may take a moment.</Muted></Card> : null}
      {generated.error ? <Card><View accessibilityRole="alert"><Body>{generated.error}</Body></View><Muted>Your available suggestions stay below. Reopen this screen to retry; repeated failures wait at least one minute.</Muted></Card> : null}
      {items.length === 0 && !generated.loading ? (
        <Card>
          <Body>{period === 'daily' ? 'No daily goal suggestions right now.' : 'No monthly insights right now.'} We only suggest something when there is a clear reason.</Body>
        </Card>
      ) : (
        items.map(r => <RecommendationCard key={r.id} recommendation={r} label={period === 'daily' ? 'Daily goal' : 'Monthly insight'} />)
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
