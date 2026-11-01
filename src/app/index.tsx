import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import type React from 'react';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HomeSuggestions } from '@/components/HomeSuggestions';
import { NotificationBell } from '@/components/NotificationBell';
import { OverallGraph } from '@/components/OverallGraph';
import { Button, Card, Divider, Muted, Row, Title } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';
import { currentMonthLabel, formatMoney } from '@/lib/format';
import { todaysTransactions, type Period } from '@/lib/graph';
import { useBudget } from '@/lib/store';

/**
 * The single page.
 *
 * Three sections stacked vertically, each tappable for more detail. There is
 * no tab bar or menu; everything else is reached from inside a section.
 *
 *   1. Daily entry       -> /entries
 *   2. Daily suggestions -> /suggestions
 *   3. Graph             -> /graph   (tap the proposed line for suggestions)
 */
export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state, categoryById } = useBudget();
  const [period, setPeriod] = useState<Period>('month');

  const today = todaysTransactions(state.transactions);
  const todayTotal = today.reduce((a, t) => a + t.amount, 0);
  const needsReview = state.transactions.filter((t) => !t.confirmed).length;

  return (
    <ScrollView style={styles.screen} keyboardShouldPersistTaps="handled">
      <View style={[styles.scroll, { paddingTop: insets.top + Spacing.md, paddingBottom: insets.bottom + Spacing.xxl }]}>
        <View style={styles.header}>
          <View>
            <Muted>{currentMonthLabel()}</Muted>
            <Title>Budget</Title>
          </View>
          <Row style={{ gap: 12 }}>
            <NotificationBell />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={() => router.push('/settings')}
              hitSlop={8}>
              <Ionicons name="settings-outline" size={24} color={Colors.textMuted} />
            </Pressable>
          </Row>
        </View>

        {/* Section 1: Daily entry */}
        <Section title="Today's spending" onPress={() => router.push('/entries')}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={styles.bigNumber}>{formatMoney(todayTotal)}</Text>
            <Muted>
              {today.length} {today.length === 1 ? 'entry' : 'entries'}
            </Muted>
          </Row>
          {today.length === 0 ? (
            <Muted>Nothing logged yet today.</Muted>
          ) : (
            <View>
              {today.slice(0, 3).map((t, i) => {
                const c = categoryById(t.categoryId);
                return (
                  <View key={t.id}>
                    {i > 0 ? <Divider /> : null}
                    <Row style={styles.entryRow}>
                      <Text style={styles.entryEmoji}>{c?.emoji ?? '📦'}</Text>
                      <Text style={styles.entryText} numberOfLines={1}>
                        {t.description}
                      </Text>
                      {!t.confirmed ? <Ionicons name="help-circle-outline" size={16} color={Colors.approaching} /> : null}
                      <Text style={styles.entryAmount}>{formatMoney(t.amount)}</Text>
                    </Row>
                  </View>
                );
              })}
              {today.length > 3 ? <Muted>+{today.length - 3} more</Muted> : null}
            </View>
          )}
          <Button
            label="＋  Add an entry"
            onPress={() => router.push('/add-expense')}
            style={{ paddingVertical: 10 }}
          />
          {needsReview > 0 ? (
            <Pressable onPress={() => router.push('/review-expense')} style={styles.reviewBanner}>
              <Ionicons name="help-circle-outline" size={16} color={Colors.approaching} />
              <Text style={styles.reviewText}>
                {needsReview} {needsReview === 1 ? 'entry needs' : 'entries need'} a category check
              </Text>
              <Ionicons name="chevron-forward" size={14} color={Colors.approaching} />
            </Pressable>
          ) : null}
        </Section>

        {/* Section 2: Daily suggestions */}
        <HomeSuggestions />

        {/* Section 3: Graph */}
        <Section
          title="Overall budget"
          onPress={() => router.push('/graph')}
          hint="Tap the dashed line for suggestions"
          cardTappable={false}>
          <OverallGraph period={period} onPeriodChange={setPeriod} height={170} />
          <Divider />
          <Pressable onPress={() => router.push('/graph')} style={styles.cardFooter} accessibilityRole="button">
            <Text style={styles.sectionMore}>See it split by category</Text>
            <Ionicons name="chevron-forward" size={14} color={Colors.primary} />
          </Pressable>
        </Section>
      </View>
    </ScrollView>
  );
}

/**
 * A section: tappable header row with chevron + card body. The card itself is
 * also tappable unless it contains its own controls (e.g. the graph toggle).
 */
function Section({
  title,
  hint,
  onPress,
  cardTappable = true,
  children,
}: {
  title: string;
  hint?: string;
  onPress: () => void;
  cardTappable?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: Spacing.sm }}>
      <Pressable onPress={onPress} style={styles.sectionHeader} accessibilityRole="button" accessibilityLabel={`${title}, see details`}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>{title}</Text>
          {hint ? <Muted>{hint}</Muted> : null}
        </View>
        <Text style={styles.sectionMore}>Details</Text>
        <Ionicons name="chevron-forward" size={16} color={Colors.primary} />
      </Pressable>
      <Card onPress={cardTappable ? onPress : undefined}>{children}</Card>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, gap: Spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: Spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionTitle: { fontSize: FontSize.lg, ...font('600'), color: Colors.text, letterSpacing: Tracking.title },
  sectionMore: { fontSize: FontSize.sm, color: Colors.primary, ...font('600'), letterSpacing: Tracking.ui },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: 2 },
  bigNumber: { fontSize: FontSize.xxl, lineHeight: 44, ...font('700'), color: Colors.text, letterSpacing: Tracking.display },
  entryRow: { paddingVertical: 8 },
  entryEmoji: { fontSize: 16, width: 22 },
  entryText: { flex: 1, fontSize: FontSize.sm, color: Colors.text, ...font('500'), letterSpacing: Tracking.ui },
  entryAmount: { fontSize: FontSize.sm, color: Colors.text, ...font('600') },
  reviewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.approachingSoft,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pill,
  },
  reviewText: { flex: 1, color: Colors.approaching, fontSize: FontSize.xs, ...font('600'), letterSpacing: Tracking.ui },
});
