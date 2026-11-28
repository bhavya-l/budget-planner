import { GoalsPanel } from '@/components/GoalsPanel';
import { Spacing } from '@/constants/theme';
import { ScrollView, StyleSheet } from 'react-native';

/** Goals dashboard page: monthly savings plan + personal milestones. */
export function GoalsTab({ contentBottomInset }: { contentBottomInset: number }) {
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingBottom: contentBottomInset }]}
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}>
      <GoalsPanel />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingRight: Spacing.xs },
});
