import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, FontSize, Spacing } from '@/constants/theme';
import { formatMoney, monthProgress } from '@/lib/format';
import type { Category } from '@/lib/types';

import { Pill, ProgressBar, statusColor } from './ui';

/**
 * Compact category summary used on the dashboard (the "simplified view").
 * Tapping opens the detailed view.
 */
export function CategoryRow({ category, spent }: { category: Category; spent: number }) {
  const router = useRouter();
  const ratio = category.budget > 0 ? spent / category.budget : 0;
  const pace = monthProgress();
  const color = statusColor(ratio, pace);

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/category/[id]', params: { id: category.id } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <Text style={styles.emoji}>{category.emoji}</Text>
      <View style={styles.main}>
        <View style={styles.header}>
          <Text style={styles.name}>{category.name}</Text>
          <Text style={styles.amount}>
            {formatMoney(spent)} <Text style={styles.of}>/ {formatMoney(category.budget)}</Text>
          </Text>
        </View>
        <ProgressBar value={ratio} pace={pace} color={color} height={6} />
      </View>
      {category.elasticity === 'fixed' ? (
        <Pill label="Fixed" color={Colors.fixed} background={Colors.fixedSoft} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  emoji: { fontSize: 22, width: 30, textAlign: 'center' },
  main: { flex: 1, gap: 6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  name: { fontSize: FontSize.md, fontWeight: '500', color: Colors.text },
  amount: { fontSize: FontSize.sm, color: Colors.text, fontWeight: '600' },
  of: { color: Colors.textMuted, fontWeight: '400' },
});
