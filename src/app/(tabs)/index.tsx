import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CategoryRow } from '@/components/CategoryRow';
import { RecommendationCard } from '@/components/RecommendationCard';
import {
  Button,
  Card,
  Divider,
  Muted,
  ProgressBar,
  Screen,
  SectionHeader,
  Title,
  statusColor,
} from '@/components/ui';
import { Colors, FontSize, Spacing } from '@/constants/theme';
import { currentMonthLabel, daysLeftInMonth, formatMoney, monthProgress } from '@/lib/format';
import { useBudget } from '@/lib/store';

/**
 * Dashboard — the "simplified view" (Figure 3).
 *
 * Shows only what a quick daily check needs:
 *   1. One forward-looking summary of the month
 *   2. The single most relevant suggestion
 *   3. Compact category summaries
 *   4. A quick way to log an expense
 * Everything deeper is a tap away.
 */
export default function DashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state, spentByCategory, totalSpent, totalBudget } = useBudget();

  const pace = monthProgress();
  const ratio = totalBudget > 0 ? totalSpent / totalBudget : 0;
  const remaining = totalBudget - totalSpent;
  const projected = pace > 0 ? totalSpent / pace : totalSpent;
  const color = statusColor(ratio, pace);

  const topRecommendation = state.recommendations.find((r) => r.status === 'open');
  const needsReview = state.transactions.filter((t) => !t.confirmed).length;

  const paceMessage =
    ratio >= 1
      ? 'You have used this month\'s plan. Let\'s look at next steps together.'
      : ratio > pace + 0.1
        ? `Spending is a little ahead of the calendar. Projected finish: ${formatMoney(projected)}.`
        : `You are on pace. Projected finish: ${formatMoney(projected)} of ${formatMoney(totalBudget)}.`;

  return (
    <Screen style={{ paddingTop: insets.top + Spacing.md }}>
      <View style={styles.header}>
        <View>
          <Muted>{currentMonthLabel()}</Muted>
          <Title>Overview</Title>
        </View>
        <Pressable onPress={() => router.push('/settings')} hitSlop={8}>
          <Ionicons name="settings-outline" size={24} color={Colors.textMuted} />
        </Pressable>
      </View>

      {/* 1. Month summary — forward-looking, not a red alert */}
      <Card>
        <Muted>Left to spend · {daysLeftInMonth()} days left</Muted>
        <Text style={styles.bigNumber}>{formatMoney(Math.max(0, remaining))}</Text>
        <ProgressBar value={ratio} pace={pace} color={color} height={10} />
        <View style={styles.summaryRow}>
          <Muted>Spent {formatMoney(totalSpent)}</Muted>
          <Muted>Planned {formatMoney(totalBudget)}</Muted>
        </View>
        <Divider />
        <Text style={[styles.paceText, { color }]}>{paceMessage}</Text>
      </Card>

      {/* 4. Quick entry — the primary action */}
      <Button label="＋  Add an expense" onPress={() => router.push('/add-expense')} />
      {needsReview > 0 ? (
        <Pressable onPress={() => router.push('/review-expense')} style={styles.reviewBanner}>
          <Ionicons name="help-circle-outline" size={18} color={Colors.approaching} />
          <Text style={styles.reviewText}>
            {needsReview} {needsReview === 1 ? 'expense needs' : 'expenses need'} a quick category check
          </Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.approaching} />
        </Pressable>
      ) : null}

      {/* 2. The single most relevant suggestion */}
      {topRecommendation ? (
        <>
          <SectionHeader title="Suggestion for you" action="See all" onAction={() => router.push('/insights')} />
          <RecommendationCard recommendation={topRecommendation} />
        </>
      ) : null}

      {/* 3. Compact category summaries */}
      <SectionHeader title="Categories" action="Adjust" onAction={() => router.push('/what-if')} />
      <Card style={{ gap: 0 }}>
        {state.categories.map((c, i) => (
          <View key={c.id}>
            {i > 0 ? <Divider /> : null}
            <CategoryRow category={c} spent={spentByCategory[c.id] ?? 0} />
          </View>
        ))}
      </Card>
      <Muted style={{ textAlign: 'center' }}>Tap a category for details. The thin line marks today.</Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  bigNumber: { fontSize: FontSize.xxl, fontWeight: '700', color: Colors.text },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
  paceText: { fontSize: FontSize.sm, fontWeight: '500', lineHeight: 20 },
  reviewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.approachingSoft,
    padding: Spacing.md,
    borderRadius: 12,
  },
  reviewText: { flex: 1, color: Colors.approaching, fontSize: FontSize.sm, fontWeight: '500' },
});
