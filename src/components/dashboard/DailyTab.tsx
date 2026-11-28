import { CategoryIcon } from '@/components/CategoryIcon';
import { HomeSuggestions } from '@/components/HomeSuggestions';
import { Button, Card, Divider, Muted, Row } from '@/components/ui';
import { Colors, FontSize, Radius, Spacing, Tracking, font } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { todaysTransactions } from '@/lib/graph';
import { useBudget } from '@/lib/store';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import type React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

/** Today's spending and daily suggestions — the day-to-day dashboard. */
export function DailyTab({ contentBottomInset }: { contentBottomInset: number }) {
  const router = useRouter();
  const { state, categoryById } = useBudget();
  const today = todaysTransactions(state.transactions);
  const todayTotal = today.reduce((a, t) => a + t.amount, 0);
  const needsReview = state.transactions.filter((t) => !t.confirmed).length;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingBottom: contentBottomInset }]}
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}>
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
                    <CategoryIcon category={c} size={28} />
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
        <Button label="＋  Add an entry" onPress={() => router.push('/add-expense')} style={{ paddingVertical: 10 }} />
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

      <HomeSuggestions />
    </ScrollView>
  );
}

function Section({
  title,
  hint,
  onPress,
  children,
}: {
  title: string;
  hint?: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: Spacing.sm }}>
      <Pressable
        onPress={onPress}
        style={styles.sectionHeader}
        accessibilityRole="button"
        accessibilityLabel={`${title}, see details`}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>{title}</Text>
          {hint ? <Muted>{hint}</Muted> : null}
        </View>
        <Text style={styles.sectionMore}>Details</Text>
        <Ionicons name="chevron-forward" size={16} color={Colors.primary} />
      </Pressable>
      <Card onPress={onPress}>{children}</Card>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { gap: Spacing.xl, paddingRight: Spacing.xs },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionTitle: { fontSize: FontSize.lg, ...font('600'), color: Colors.text, letterSpacing: Tracking.title },
  sectionMore: { fontSize: FontSize.sm, color: Colors.primary, ...font('600'), letterSpacing: Tracking.ui },
  bigNumber: { fontSize: FontSize.xxl, lineHeight: 44, ...font('700'), color: Colors.text, letterSpacing: Tracking.display },
  entryRow: { paddingVertical: 8 },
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
