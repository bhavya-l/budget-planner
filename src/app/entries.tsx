import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Card, Divider, Muted, Pill, Row, Screen, SectionHeader } from '@/components/ui';
import { Colors, FontSize, Spacing } from '@/constants/theme';
import { formatMoney } from '@/lib/format';
import { groupByDay } from '@/lib/graph';
import { useBudget } from '@/lib/store';

/**
 * Daily entry detail — every logged expense, grouped by day with a daily
 * total. Tapping an unconfirmed entry opens the category check; a confirmed
 * one opens its category.
 */
export default function EntriesScreen() {
  const router = useRouter();
  const { state, categoryById } = useBudget();
  const days = groupByDay(state.transactions);
  const dailyAllowance = state.categories.reduce((a, c) => a + c.budget, 0) / new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();

  return (
    <Screen>
      <Button label="＋  Add an entry" onPress={() => router.push('/add-expense')} />
      <Muted>
        Your plan works out to about {formatMoney(Math.round(dailyAllowance))} a day. Days above that are marked, not punished.
      </Muted>

      {days.length === 0 ? (
        <Card>
          <Muted>No entries yet. Add one above.</Muted>
        </Card>
      ) : null}

      {days.map(({ dayKey, date, items, total }) => (
        <View key={dayKey} style={{ gap: Spacing.sm }}>
          <SectionHeader title={dayLabel(date)} />
          <Card style={{ gap: 0 }}>
            <Row style={styles.totalRow}>
              <Muted>Day total</Muted>
              <Row>
                {total > dailyAllowance ? (
                  <Pill label="Above daily pace" color={Colors.approaching} background={Colors.approachingSoft} />
                ) : null}
                <Text style={styles.total}>{formatMoney(total)}</Text>
              </Row>
            </Row>
            <Divider />
            {items.map((t, i) => {
              const c = categoryById(t.categoryId);
              return (
                <View key={t.id}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable
                    onPress={() =>
                      t.confirmed
                        ? router.push({ pathname: '/category/[id]', params: { id: t.categoryId } })
                        : router.push({ pathname: '/review-expense', params: { id: t.id } })
                    }
                    style={styles.row}>
                    <Text style={styles.emoji}>{c?.emoji ?? '📦'}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.description}>{t.description}</Text>
                      <Muted>
                        {c?.name ?? 'Uncategorized'}
                        {!t.confirmed ? ' · tap to confirm category' : ''}
                      </Muted>
                    </View>
                    {!t.confirmed ? <Ionicons name="help-circle-outline" size={16} color={Colors.approaching} /> : null}
                    <Text style={styles.amount}>{formatMoney(t.amount)}</Text>
                  </Pressable>
                </View>
              );
            })}
          </Card>
        </View>
      ))}
    </Screen>
  );
}

function dayLabel(date: Date): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - date.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

const styles = StyleSheet.create({
  totalRow: { justifyContent: 'space-between', paddingBottom: Spacing.sm },
  total: { fontSize: FontSize.md, fontWeight: '700', color: Colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  emoji: { fontSize: 18, width: 26, textAlign: 'center' },
  description: { fontSize: FontSize.md, color: Colors.text, fontWeight: '500' },
  amount: { fontSize: FontSize.md, color: Colors.text, fontWeight: '600' },
});
