import { isCurrentMonth } from '@/lib/notifications';
import { CategoryIcon } from '@/components/CategoryIcon';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Body,
  Button,
  Card,
  Divider,
  Muted,
  Pill,
  ProgressBar,
  Row,
  Screen,
  SectionHeader,
  statusColor,
} from '@/components/ui';
import { Colors, FontSize, Spacing, font } from '@/constants/theme';
import { formatMoney, formatShortDate, monthProgress } from '@/lib/format';
import { useBudget } from '@/lib/store';

/**
 * Category detail — the "detailed view" (Figure 3).
 *
 * Only shown on request. Explains what kind of category this is (fixed vs.
 * flexible, recurring), how spending compares to pace, and lists the
 * individual transactions with a way to correct their category.
 */
export default function CategoryDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, spentByCategory, categoryById } = useBudget();
  const category = categoryById(id);

  if (!category) {
    return (
      <Screen>
        <Body>Category not found.</Body>
      </Screen>
    );
  }

  const spent = spentByCategory[category.id] ?? 0;
  const pace = monthProgress();
  const ratio = category.budget > 0 ? spent / category.budget : 0;
  const color = statusColor(ratio, pace);
  const projected = pace > 0 ? spent / pace : spent;
  const transactions = state.transactions
    .filter((t) => t.categoryId === category.id && isCurrentMonth(t.date, new Date()))
    .sort((a, b) => b.date.localeCompare(a.date));

  const isFixed = category.elasticity === 'fixed';
  const isArchived = state.archivedCategories?.some(c => c.id === category.id) ?? false;

  return (
    <>
      <Stack.Screen options={{ title: category.name, headerTitle: () => <Row>
        <CategoryIcon category={category} size={28} />
        <Text numberOfLines={1} style={{ ...font('600'), fontSize: 17, color: Colors.text }}>{category.name}</Text>
      </Row> }} />
      <Screen>
        <Card>
          <Row>
            {isArchived ? <Pill label="Archived" /> : null}
            {isFixed ? (
              <Pill label="Fixed" color={Colors.fixed} background={Colors.fixedSoft} />
            ) : (
              <Pill label="Flexible" color={Colors.elastic} background={Colors.elasticSoft} />
            )}
            {category.recurring ? <Pill label="Recurring" /> : null}
          </Row>
          <Text style={styles.bigNumber}>
            {formatMoney(spent)} <Text style={styles.of}>{isArchived ? 'recorded this month' : `of ${formatMoney(category.budget)}`}</Text>
          </Text>
          {!isArchived ? <ProgressBar value={ratio} pace={pace} color={color} height={10} /> : null}
          <Muted>
            {isArchived
              ? 'This category was retired by a monthly review. Recorded entries keep their original category.'
              : isFixed
              ? 'This is a recurring, non-negotiable expense. Suggestions never move money out of it.'
              : ratio > pace + 0.1
                ? `A bit ahead of pace. At this rate you'd finish around ${formatMoney(projected)}.`
                : `On pace. At this rate you'd finish around ${formatMoney(projected)}.`}
          </Muted>
        </Card>

        {!isFixed && !isArchived ? (
          <Button
            label="Adjust this plan in What-if"
            variant="secondary"
            onPress={() => router.push({ pathname: '/what-if', params: { focus: category.id } })}
          />
        ) : null}

        <SectionHeader title={`This month (${transactions.length})`} />
        <Card style={{ gap: 0 }}>
          {transactions.length === 0 ? <Muted>No expenses yet this month.</Muted> : null}
          {transactions.map((t, i) => (
            <View key={t.id}>
              {i > 0 ? <Divider /> : null}
              <Pressable
                onPress={() => router.push({ pathname: '/review-expense', params: { id: t.id } })}
                disabled={t.confirmed}
                style={styles.txRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txDescription}>{t.description}</Text>
                  <Muted>
                    {formatShortDate(t.date)}
                    {!t.confirmed ? ' · tap to confirm category' : ''}
                  </Muted>
                </View>
                <Text style={styles.txAmount}>{formatMoney(t.amount)}</Text>
              </Pressable>
            </View>
          ))}
        </Card>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  bigNumber: { fontSize: FontSize.xl, ...font('700'), color: Colors.text },
  of: { fontSize: FontSize.md, color: Colors.textMuted, ...font('400') },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  txDescription: { fontSize: FontSize.md, color: Colors.text, ...font('500') },
  txAmount: { fontSize: FontSize.md, color: Colors.text, ...font('600') },
});
